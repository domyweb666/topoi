// 結構層的地標(2026-11-01,docs/lod-redesign-2026-11-01.md 第 4 期,多米選「連入最多 30 張」)。
//
// 卡片在螢幕上窄於 TITLE_MIN_CARD_W 之後找路層不畫標題,鳥瞰只剩色塊。這裡挑連入數最多的卡
// 繼續掛 12px 標題,像國家級地圖上只剩首都:照連入數排序、貪婪擺放,跟已放的標籤相交就跳過
// (地圖的 label decluttering)。只看視口內的卡,所以拉近到某一區時,換成那一區最常被連到的卡當地標
import type { Card } from '../store/cardStore'
import { TITLE_FONT, TITLE_MIN_CARD_W, layoutTitleLines, titleMeasure, wayfindingTitle } from './cardCanvasWayfinding'

export const LANDMARK_MAX = 30
// 結構層從這個 zoom 開始:標準寬 480 的卡窄到 TITLE_MIN_CARD_W 的倍率(約 0.133)。
// 連線用它決定要不要只畫跨群組的線;卡片寬窄不一,標題與地標仍然逐張看螢幕寬
export const STRUCTURE_BELOW_ZOOM = TITLE_MIN_CARD_W / 480

const LABEL_MAX_TEXT_W = 160
const LABEL_PAD_X = 6
const LABEL_H = 20
// 標籤之間至少空這麼多,貼在一起讀起來像同一條
const LABEL_GAP = 4
const LABEL_BG = 'rgba(255, 255, 255, 0.92)'
const LABEL_BORDER = 'rgba(139, 90, 113, 0.35)'
const LABEL_COLOR = '#1d1d1f'

export type LandmarkCandidate = { id: string; rank: number; cx: number; cy: number }
export type LandmarkLabel = { id: string; text: string; x: number; y: number; w: number; h: number }
export type LabelText = { text: string; w: number }

// 連入數排名:0 是最多。連入 0 的卡不當地標(沒人連到,算不上路標)。同票照 id 排,
// 平移時名次不會因為 Map 走訪順序跳動。linkStore 換新 Map 才重排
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

// 純函式,給單元測試:candidates 是視口內、自己沒畫標題的卡(螢幕座標的中心點)。
// labelOf 回傳 null 的卡(沒有標題)跳過,不佔名額
export function pickLandmarks(
  candidates: LandmarkCandidate[],
  labelOf: (id: string) => LabelText | null,
  max = LANDMARK_MAX,
): LandmarkLabel[] {
  const sorted = candidates.slice().sort((a, b) => a.rank - b.rank)
  const placed: LandmarkLabel[] = []
  for (const c of sorted) {
    if (placed.length >= max) break
    const label = labelOf(c.id)
    if (!label) continue
    const w = label.w + LABEL_PAD_X * 2
    const x = c.cx - w / 2
    const y = c.cy - LABEL_H / 2
    let hit = false
    for (const o of placed) {
      if (
        x < o.x + o.w + LABEL_GAP &&
        o.x < x + w + LABEL_GAP &&
        y < o.y + o.h + LABEL_GAP &&
        o.y < y + LABEL_H + LABEL_GAP
      ) {
        hit = true
        break
      }
    }
    if (!hit) placed.push({ id: c.id, text: label.text, x, y, w, h: LABEL_H })
  }
  return placed
}

// 標籤文字與寬度:一行、放不下加「…」。以 Card 物件為 key,編輯換新物件自動失效
const labelCache = new WeakMap<Card, LabelText | null>()

export function landmarkLabel(ctx: CanvasRenderingContext2D, card: Card | undefined): LabelText | null {
  if (!card) return null
  const hit = labelCache.get(card)
  if (hit !== undefined) return hit
  const lines = layoutTitleLines((t) => titleMeasure(ctx, t), wayfindingTitle(card).text, LABEL_MAX_TEXT_W, 1)
  let label: LabelText | null = null
  if (lines.length > 0) {
    let w = 0
    for (const ch of lines[0]) w += titleMeasure(ctx, ch)
    label = { text: lines[0], w }
  }
  labelCache.set(card, label)
  return label
}

// 畫在螢幕座標(ctx 只乘 dpr),疊在色塊與選取框之上;字的起點與基線取整到裝置像素,平移中也銳利
export function drawLandmarks(ctx: CanvasRenderingContext2D, labels: LandmarkLabel[], dpr: number): void {
  if (labels.length === 0) return
  ctx.save()
  ctx.globalAlpha = 1
  ctx.beginPath()
  for (const l of labels) ctx.roundRect(l.x, l.y, l.w, l.h, 4)
  ctx.fillStyle = LABEL_BG
  ctx.fill()
  ctx.strokeStyle = LABEL_BORDER
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.font = TITLE_FONT
  ctx.fillStyle = LABEL_COLOR
  ctx.textBaseline = 'middle'
  for (const l of labels) {
    const tx = Math.round((l.x + LABEL_PAD_X) * dpr) / dpr
    const ty = Math.round((l.y + l.h / 2) * dpr) / dpr
    ctx.fillText(l.text, tx, ty)
  }
  ctx.restore()
}
