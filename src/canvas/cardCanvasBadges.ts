// 找路層的角標(2026-11-01 第 2 期):DOM 門檻拉到 0.75 之後,0.42–0.75 這段的卡沒有 DOM,
// 「問題集 N/M」「草稿」角標在 canvas 補畫,找卡的線索才不會因為拉遠就不見。
// 跟標題一樣固定螢幕字級(10px),位置對齊 DOM(src/card/CardFooter.tsx + cardIndex.css):
// 右上角是角標再盧曼編號章(2026-12-09 方向 A 第 4 期),右下是連進來 / 連出去兩個數字(取代以前的「↩ n」)。
// 頁腳的標籤膠囊拉遠不畫:10px 的標籤字擠在卡底只會變成一排色點,找卡靠的是標題與編號
import type { Card } from '../store/cardStore'
import { questionStats } from '../card/questionSet'
import { noteStatus } from '../card/noteStatus'
import { useLinkStore } from '../link/linkStore'
import { extractCardTags } from '../card/tags'
import { FONT_FAMILY } from './cardCanvasStyles'
import { pal } from './canvasPalette'

export const BADGE_PX = 10
export const BADGE_H = 15
const PAD_X = 6
const RADIUS = 7.5
// 編號章是方角(DOM 的 --r-sm 6 在 12px 字上,照 10px 等比)
const STAMP_RADIUS = 5
const BADGE_FONT = `600 ${BADGE_PX}px ${FONT_FAMILY}`
const DRAFT_FONT = `400 ${BADGE_PX}px ${FONT_FAMILY}`
const COUNT_FONT = `400 ${BADGE_PX}px ${FONT_FAMILY}`
// 跟 DOM 的 --ap-font-mono 同一串:編號是 21/3d1 這種,等寬字才讀得出層級
const STAMP_FONT = `600 ${BADGE_PX}px ui-monospace, "SF Mono", Menlo, "Cascadia Mono", Consolas, monospace`
// 跟 cardIndex.css 同一組:--cb-accent-bg / --cb-accent-deep / --ap-text-2(值在 canvasPalette)
// 卡片在螢幕上至少這麼大才放角標(480 寬的卡約 zoom 0.23)
export const BADGE_MIN_W = 110
export const BADGE_MIN_H = 44

export type Badge = { text: string; bg: string | null; fg: string; font: string; radius?: number }

// questionStats 每次都切整張 md;每幀每張卡都問,以 Card 為 key 記住
const qaCache = new WeakMap<Card, { total: number; answered: number }>()
export function qaStatsOf(card: Card): { total: number; answered: number } {
  const hit = qaCache.get(card)
  if (hit) return hit
  const v = questionStats(card.md)
  qaCache.set(card, v)
  return v
}

// 右上角:問題集優先(它是主軸),否則草稿小字;都不是就沒有
export function topBadgeFor(card: Card): Badge | null {
  const q = qaStatsOf(card)
  if (q.total > 0) return { text: `問題集 ${q.answered}/${q.total}`, bg: pal().accentBg, fg: pal().accentDeep, font: BADGE_FONT }
  if (noteStatus(card.md) === 'draft') return { text: '草稿', bg: null, fg: pal().textMuted, font: DRAFT_FONT }
  return null
}

// DOM 頁腳那一列的高(cardIndex.css 的 .cardbox-card-foot):有標籤或連結的卡,內文底下多這一列(第 3b 期)。
// 完整卡片與找路層排內文時都先從卡高扣掉,格子才落在跟 DOM 一樣的地方
export const CARD_FOOT_H = 24
export function cardFootH(card: Card): number {
  if (extractCardTags(card).length > 0) return CARD_FOOT_H
  return (useLinkStore.getState().countByCardId.get(card.id) ?? 0) > 0 ? CARD_FOOT_H : 0
}

// 右上角最右邊:盧曼編號章。沒有編號的卡沒有
export function stampBadgeFor(card: Card): Badge | null {
  const id = card.luhmannId?.trim()
  if (!id) return null
  return { text: id, bg: pal().accentBg, fg: pal().accentDeep, font: STAMP_FONT, radius: STAMP_RADIUS }
}

// 右下角:連進來 / 連出去。連出去 = 總數 − 連進來(同 CardFooter)
export type LinkCounts = { inbound: number; outbound: number }
export function linkCountsFor(card: Card): LinkCounts | null {
  const s = useLinkStore.getState()
  const total = s.countByCardId.get(card.id) ?? 0
  if (total <= 0) return null
  const inbound = s.inboundCountByCardId.get(card.id) ?? 0
  return { inbound, outbound: Math.max(0, total - inbound) }
}

// 角標字串的種類有限(問題集 a/t、草稿、編號、數字),直接以 font|text 為 key 記寬度
const widthCache = new Map<string, number>()
const MAX_WIDTHS = 4000
export function badgeWidth(ctx: CanvasRenderingContext2D, b: Badge): number {
  const key = `${b.font}|${b.text}`
  const hit = widthCache.get(key)
  if (hit !== undefined) return hit
  ctx.font = b.font
  const w = ctx.measureText(b.text).width + (b.bg ? PAD_X * 2 : 0)
  if (widthCache.size >= MAX_WIDTHS) widthCache.clear()
  widthCache.set(key, w)
  return w
}

// 以右上角 (rightX, topY) 為準往左畫。螢幕座標,起點取整到裝置像素(同標題)
export function drawBadge(ctx: CanvasRenderingContext2D, b: Badge, rightX: number, topY: number, dpr: number): number {
  const w = badgeWidth(ctx, b)
  const x = Math.round((rightX - w) * dpr) / dpr
  const y = Math.round(topY * dpr) / dpr
  if (b.bg) {
    ctx.fillStyle = b.bg
    ctx.beginPath()
    ctx.roundRect(x, y, w, BADGE_H, b.radius ?? RADIUS)
    ctx.fill()
  }
  ctx.font = b.font
  ctx.fillStyle = b.fg
  ctx.textBaseline = 'top'
  ctx.fillText(b.text, x + (b.bg ? PAD_X : 0), y + 2)
  return w
}

// 連結數的箭頭:DOM 是 12px 的 SVG(viewBox 24,折線 15,6 → 9,12 → 15,18),這裡畫成字高大小
const CHEVRON = BADGE_PX
const CHEVRON_GAP = 2
const COUNT_GAP = 6

function countWidth(ctx: CanvasRenderingContext2D, n: number): number {
  return CHEVRON + CHEVRON_GAP + badgeWidth(ctx, { text: String(n), bg: null, fg: '', font: COUNT_FONT })
}

function drawChevron(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 'in' | 'out'): void {
  const k = CHEVRON / 24
  const tip = dir === 'in' ? 9 : 15
  const tail = dir === 'in' ? 15 : 9
  ctx.beginPath()
  ctx.moveTo(x + tail * k, y + 6 * k)
  ctx.lineTo(x + tip * k, y + 12 * k)
  ctx.lineTo(x + tail * k, y + 18 * k)
  ctx.stroke()
}

// 右下角的「‹ 連進來 › 連出去」,以 (rightX, topY) 為右上角往左排;回傳寬度
export function drawLinkCounts(ctx: CanvasRenderingContext2D, c: LinkCounts, rightX: number, topY: number, dpr: number): number {
  const wIn = countWidth(ctx, c.inbound)
  const wOut = countWidth(ctx, c.outbound)
  const w = wIn + COUNT_GAP + wOut
  const x = Math.round((rightX - w) * dpr) / dpr
  const y = Math.round(topY * dpr) / dpr
  const color = pal().text2
  // 呼叫端(canvasLayerDraw)整個迴圈共用一組卡片外框的 strokeStyle / lineWidth,畫完要還原
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = color
  ctx.font = COUNT_FONT
  ctx.textBaseline = 'top'
  const chevY = y + (BADGE_H - CHEVRON) / 2
  drawChevron(ctx, x, chevY, 'in')
  ctx.fillText(String(c.inbound), x + CHEVRON + CHEVRON_GAP, y + 2)
  const x2 = x + wIn + COUNT_GAP
  drawChevron(ctx, x2, chevY, 'out')
  ctx.fillText(String(c.outbound), x2 + CHEVRON + CHEVRON_GAP, y + 2)
  ctx.restore()
  return w
}
