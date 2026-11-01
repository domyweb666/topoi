// 結構層的地標(2026-11-01,docs/lod-redesign-2026-11-01.md 第 4 期)。
//
// 卡片在螢幕上窄於 TITLE_MIN_CARD_W 之後找路層不畫標題,鳥瞰只剩色塊。這裡讓色塊繼續掛 12px 標題,
// 像地圖拉遠時只剩大城市的名字:照連入數排序、貪婪擺放,跟已放的標籤相交就跳過(地圖的 label decluttering)。
// 第一版(多米選「連入最多 30 張」)只給有人連進來的卡、最多 30 張;多米實際看了問「為什麼有些卡沒有標題」,
// 改成每張卡都是候選、不設上限,擠不下的才讓位,連入多的先放。只看視口內的卡
import type { Card } from '../store/cardStore'
import { fromKindOf, toKindOf, type Link } from '../link/linkStore'
import { TITLE_FONT, layoutTitleLines, titleMeasure, wayfindingTitle } from './cardCanvasTitle'
import { TITLE_MIN_CARD_W } from './cardCanvasWayfinding'
import { pal } from './canvasPalette'

// 結構層從這個 zoom 開始:標準寬 480 的卡窄到 TITLE_MIN_CARD_W 的倍率(約 0.133)。
// 連線用它決定要不要只畫跨群組的線;卡片寬窄不一,標題與地標仍然逐張看螢幕寬
export const STRUCTURE_BELOW_ZOOM = TITLE_MIN_CARD_W / 480

// 一行約 9 個中文字,最多兩行(多米:名稱要分段,不要一整行很長)
const LABEL_MAX_TEXT_W = 112
const LABEL_MAX_LINES = 2
const LABEL_LINE_H = 16
const LABEL_PAD_X = 6
const LABEL_PAD_Y = 3
// 標籤之間至少空這麼多,貼在一起讀起來像同一條
const LABEL_GAP = 4
// 沒人連進來的卡排在所有有連入的卡後面;彼此之間用 id 的雜湊排,平移時名次不跳
const UNLINKED_BASE = 1e9

// top / bottom 是卡片在螢幕上的上下緣:放中間會撞時,改試卡片正上方、正下方(地圖標地名的多錨點)
export type LandmarkCandidate = { id: string; rank: number; cx: number; cy: number; top: number; bottom: number }
export type LandmarkLabel = { id: string; lines: string[]; x: number; y: number; w: number; h: number }
export type LabelText = { lines: string[]; w: number }

// 連入數排名:0 是最多,同票照 id 排。linkStore 換新 Map 才重排
let rankSrc: Map<string, number> | null = null
let rankOf = new Map<string, number>()

export function landmarkRank(inbound: Map<string, number>): Map<string, number> {
  if (inbound === rankSrc) return rankOf
  const ids: string[] = []
  inbound.forEach((n, id) => {
    if (n > 0) ids.push(id)
  })
  ids.sort((a, b) => (inbound.get(b) ?? 0) - (inbound.get(a) ?? 0) || (a < b ? -1 : a > b ? 1 : 0))
  rankOf = new Map(ids.map((id, i) => [id, i]))
  rankSrc = inbound
  return rankOf
}

const hashCache = new Map<string, number>()
function idHash(id: string): number {
  const hit = hashCache.get(id)
  if (hit !== undefined) return hit
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  const v = (h >>> 0) / 4294967296
  hashCache.set(id, v)
  return v
}

// 給候選排序用的名次:有連入的照排名,沒有的排後面
export function landmarkOrder(rank: Map<string, number>, id: string): number {
  return rank.get(id) ?? UNLINKED_BASE + idHash(id)
}

// 鄰居的名次排在所有人前面:擠的時候它們先放、別人讓位
export const NEIGHBOR_RANK = -1

// 選取或懸停的卡(focus)的鄰居:跟它有連線的卡(2026-11-02,設計文件第 4 期「選取或懸停時鄰居標題
// 一律畫出來」當時沒做完)。結構層裡自己不畫標題的鄰居,地標優先放、框成強調色,
// 拉遠看一張卡連到哪些卡時不用一張張滑過去。群組端點不算(群組有自己的膠囊標題)
export function focusNeighbors(
  focus: Iterable<string>,
  linkIdsByNodeId: Map<string, Set<string>>,
  links: Map<string, Link>,
): Set<string> {
  const out = new Set<string>()
  for (const id of focus) {
    const ids = linkIdsByNodeId.get(id)
    if (!ids) continue
    for (const linkId of ids) {
      const l = links.get(linkId)
      if (!l) continue
      if (l.fromId === id && toKindOf(l) === 'card') out.add(l.toId)
      else if (l.toId === id && fromKindOf(l) === 'card') out.add(l.fromId)
    }
  }
  for (const id of focus) out.delete(id)
  return out
}

// 重疊檢查用的格子:幾千個候選逐一跟已放的標籤比會是平方級,改成只看標籤蓋到的格子
const CELL = 64

// 純函式,給單元測試:candidates 是視口內、自己沒畫標題的卡(螢幕座標的中心點)。
// labelOf 回傳 null 的卡(沒有標題)跳過
export function pickLandmarks(
  candidates: LandmarkCandidate[],
  labelOf: (id: string) => LabelText | null,
  max = Infinity,
): LandmarkLabel[] {
  const sorted = candidates.slice().sort((a, b) => a.rank - b.rank)
  const placed: LandmarkLabel[] = []
  const grid = new Map<number, LandmarkLabel[]>()
  const cellKey = (gx: number, gy: number) => gx * 65536 + gy
  for (const c of sorted) {
    if (placed.length >= max) break
    const label = labelOf(c.id)
    if (!label) continue
    const w = label.w + LABEL_PAD_X * 2
    const h = label.lines.length * LABEL_LINE_H + LABEL_PAD_Y * 2
    const x = c.cx - w / 2
    const collides = (y: number): boolean => {
      for (let gx = Math.floor((x - LABEL_GAP) / CELL); gx <= Math.floor((x + w + LABEL_GAP) / CELL); gx++) {
        for (let gy = Math.floor((y - LABEL_GAP) / CELL); gy <= Math.floor((y + h + LABEL_GAP) / CELL); gy++) {
          const cell = grid.get(cellKey(gx, gy))
          if (!cell) continue
          for (const o of cell) {
            if (
              x < o.x + o.w + LABEL_GAP &&
              o.x < x + w + LABEL_GAP &&
              y < o.y + o.h + LABEL_GAP &&
              o.y < y + h + LABEL_GAP
            ) {
              return true
            }
          }
        }
      }
      return false
    }
    // 先放卡片中間;撞了試正上方、正下方,三個都撞才讓位
    let y = c.cy - h / 2
    if (collides(y)) {
      y = c.top - h - 2
      if (collides(y)) {
        y = c.bottom + 2
        if (collides(y)) continue
      }
    }
    const l: LandmarkLabel = { id: c.id, lines: label.lines, x, y, w, h }
    placed.push(l)
    for (let gx = Math.floor(x / CELL); gx <= Math.floor((x + w) / CELL); gx++) {
      for (let gy = Math.floor(y / CELL); gy <= Math.floor((y + h) / CELL); gy++) {
        const k = cellKey(gx, gy)
        const cell = grid.get(k)
        if (cell) cell.push(l)
        else grid.set(k, [l])
      }
    }
  }
  return placed
}

// 標籤的分行與寬度:最多兩行、放不下加「…」。以 Card 物件為 key,編輯換新物件自動失效
const labelCache = new WeakMap<Card, LabelText | null>()

export function landmarkLabel(ctx: CanvasRenderingContext2D, card: Card | undefined): LabelText | null {
  if (!card) return null
  const hit = labelCache.get(card)
  if (hit !== undefined) return hit
  const lines = layoutTitleLines(
    (t) => titleMeasure(ctx, t),
    wayfindingTitle(card).text,
    LABEL_MAX_TEXT_W,
    LABEL_MAX_LINES,
  )
  let label: LabelText | null = null
  if (lines.length > 0) {
    let w = 0
    for (const line of lines) {
      let lw = 0
      for (const ch of line) lw += titleMeasure(ctx, ch)
      if (lw > w) w = lw
    }
    label = { lines, w }
  }
  labelCache.set(card, label)
  return label
}

// 畫在螢幕座標(ctx 只乘 dpr),疊在色塊與選取框之上;字的起點與基線取整到裝置像素,平移中也銳利
// emphasis 裡的(鄰居)框成強調色、線粗一點,跟一般地標分得開
export function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  labels: LandmarkLabel[],
  dpr: number,
  emphasis?: { ids: Set<string>; color: string },
): void {
  if (labels.length === 0) return
  ctx.save()
  ctx.globalAlpha = 1
  ctx.beginPath()
  for (const l of labels) ctx.roundRect(l.x, l.y, l.w, l.h, 4)
  ctx.fillStyle = pal().labelBg
  ctx.fill()
  ctx.strokeStyle = pal().labelBorder
  ctx.lineWidth = 1
  ctx.stroke()
  if (emphasis && emphasis.ids.size > 0) {
    ctx.beginPath()
    for (const l of labels) if (emphasis.ids.has(l.id)) ctx.roundRect(l.x, l.y, l.w, l.h, 4)
    ctx.strokeStyle = emphasis.color
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.font = TITLE_FONT
  ctx.fillStyle = pal().text
  ctx.textBaseline = 'middle'
  for (const l of labels) {
    const tx = Math.round((l.x + LABEL_PAD_X) * dpr) / dpr
    for (let i = 0; i < l.lines.length; i++) {
      const ty = Math.round((l.y + LABEL_PAD_Y + (i + 0.5) * LABEL_LINE_H) * dpr) / dpr
      ctx.fillText(l.lines[i], tx, ty)
    }
  }
  ctx.restore()
}
