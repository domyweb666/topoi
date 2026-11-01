import type { CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import { linkCurve, resolveNodeBox, type Bezier } from '../link/linkGeometry'
import { fromKindOf, toKindOf, type Link, type LinkEndKind } from '../link/linkStore'

// 找路層連線的世界座標幾何快取(2026-11-01)。
// 平移、縮放時卡片與群組都沒動,每條線的貝茲曲線、外框、箭頭角度在世界座標裡都是同一份;以前 drawLinks
// 每幀對每條線重算 resolveNodeBox + linkCurve,5000 張 + 8600 條拉到鳥瞰,JS 每幀花 1.3ms 在這裡,多半是配置小物件。
//
// 失效靠 ref:三個 store 一律不可變更新(改一張卡就換新的 placement 物件與新的 Map)。每筆記住它是對著哪一份
// placements / sections 驗過的;同一份就直接命中,換了就只比兩個端點物件,端點沒換(這張卡沒動)照樣沿用。
// 拖一張卡只重算連到它的線。links 換了(新增、刪除、反轉)整包清掉,那種操作一次只有一幀。
//
// 同一幀的去重也放在這裡:兩端的卡都在視口內的線,drawLinks 會從兩端各走到一次。以前另開一個 seen Set,
// 加上 links.get 與查快取,一條線要做四五次字串查表;現在每筆帶這一幀的戳記,一次查表就知道畫過沒有。

export type LinkCurve = {
  b: Bezier
  // 四個點的世界座標範圍:曲線在控制點的凸包內,drawLinks 拿這個做視口剔除
  minX: number
  maxX: number
  minY: number
  maxY: number
  // 箭頭朝向(終點切線),世界座標算一次,縮放不變
  angle: number
}

export type LinkHit = { link: Link; curve: LinkCurve }

type Entry = LinkHit & {
  from: CardPlacement | Section
  to: CardPlacement | Section
  placements: Map<string, CardPlacement>
  sections: Map<string, Section>
  frame: number
}

const cache = new Map<string, Entry>()
let cachedLinks: Map<string, Link> | null = null
let frameNo = 0

function endpointOf(
  id: string,
  kind: LinkEndKind,
  placements: Map<string, CardPlacement>,
  sections: Map<string, Section>,
): CardPlacement | Section | undefined {
  return kind === 'section' ? sections.get(id) : placements.get(id)
}

// 每幀開頭呼叫一次,回傳這一幀的查詢函式。回 null 的兩種情況:這條線這一幀已經查過(呼叫端跳過即可),
// 或端點不存在(卡片或群組已刪)
export function linkCurveFrame(
  links: Map<string, Link>,
  placements: Map<string, CardPlacement>,
  sections: Map<string, Section>,
): (linkId: string) => LinkHit | null {
  if (links !== cachedLinks) {
    cache.clear()
    cachedLinks = links
  }
  const frame = ++frameNo
  return (linkId) => {
    const hit = cache.get(linkId)
    if (hit !== undefined) {
      if (hit.frame === frame) return null
      // links 沒換(換了上面已經整包清掉),hit.link 一定是現在這條
      if (hit.placements === placements && hit.sections === sections) {
        hit.frame = frame
        return hit
      }
    }
    const link = hit !== undefined ? hit.link : links.get(linkId)
    if (link === undefined) return null
    const from = endpointOf(link.fromId, fromKindOf(link), placements, sections)
    const to = endpointOf(link.toId, toKindOf(link), placements, sections)
    if (from === undefined || to === undefined) {
      cache.delete(linkId)
      return null
    }
    if (hit !== undefined && hit.from === from && hit.to === to) {
      hit.placements = placements
      hit.sections = sections
      hit.frame = frame
      return hit
    }
    // 端點剛驗過存在,resolveNodeBox 一定有值
    const b = linkCurve(
      resolveNodeBox(link.fromId, fromKindOf(link), placements, sections)!,
      resolveNodeBox(link.toId, toKindOf(link), placements, sections)!,
    )
    const entry: Entry = {
      link,
      curve: {
        b,
        minX: Math.min(b.x1, b.c1x, b.c2x, b.x2),
        maxX: Math.max(b.x1, b.c1x, b.c2x, b.x2),
        minY: Math.min(b.y1, b.c1y, b.c2y, b.y2),
        maxY: Math.max(b.y1, b.c1y, b.c2y, b.y2),
        angle: Math.atan2(b.y2 - b.c2y, b.x2 - b.c2x),
      },
      from,
      to,
      placements,
      sections,
      frame,
    }
    cache.set(linkId, entry)
    return entry
  }
}

// 測試用:模組級快取在測試之間清乾淨
export function resetLinkCurveCache(): void {
  cache.clear()
  cachedLinks = null
}
