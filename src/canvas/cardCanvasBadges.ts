// 找路層的角標(2026-11-01 第 2 期):DOM 門檻拉到 0.75 之後,0.42–0.75 這段的卡沒有 DOM,
// 「問題集 N/M」「↩ n」「草稿」三個角標在 canvas 補畫,找卡的線索才不會因為拉遠就不見。
// 跟標題一樣固定螢幕字級(10px),位置對齊 DOM:問題集 / 草稿在右上、反向連結在右下。
import type { Card } from '../store/cardStore'
import { questionStats } from '../card/questionSet'
import { noteStatus } from '../card/noteStatus'
import { useLinkStore } from '../link/linkStore'
import { FONT_FAMILY } from './cardCanvasStyles'

export const BADGE_PX = 10
export const BADGE_H = 15
const PAD_X = 6
const RADIUS = 7.5
const BADGE_FONT = `600 ${BADGE_PX}px ${FONT_FAMILY}`
const DRAFT_FONT = `400 ${BADGE_PX}px ${FONT_FAMILY}`
// 跟 App.css 同一組:--cb-accent-bg / --cb-accent-deep / .cardbox-backlink-badge 的 0.10 / --hb-text-muted
const ACCENT_BG = 'rgba(139, 90, 113, 0.12)'
const ACCENT_DEEP = '#6e4459'
const BACKLINK_BG = 'rgba(139, 90, 113, 0.10)'
const MUTED = '#86868b'
// 卡片在螢幕上至少這麼大才放角標(480 寬的卡約 zoom 0.23)
export const BADGE_MIN_W = 110
export const BADGE_MIN_H = 44

export type Badge = { text: string; bg: string | null; fg: string; font: string }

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
  if (q.total > 0) return { text: `問題集 ${q.answered}/${q.total}`, bg: ACCENT_BG, fg: ACCENT_DEEP, font: BADGE_FONT }
  if (noteStatus(card.md) === 'draft') return { text: '草稿', bg: null, fg: MUTED, font: DRAFT_FONT }
  return null
}

// 右下角:被幾張卡連到
export function backlinkBadgeFor(card: Card): Badge | null {
  const n = useLinkStore.getState().inboundCountByCardId.get(card.id) ?? 0
  if (n <= 0) return null
  return { text: `↩ ${n}`, bg: BACKLINK_BG, fg: ACCENT_DEEP, font: BADGE_FONT }
}

// 角標字串的種類有限(問題集 a/t、↩ n、草稿),直接以 font|text 為 key 記寬度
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
    ctx.roundRect(x, y, w, BADGE_H, RADIUS)
    ctx.fill()
  }
  ctx.font = b.font
  ctx.fillStyle = b.fg
  ctx.textBaseline = 'top'
  ctx.fillText(b.text, x + (b.bg ? PAD_X : 0), y + 2)
  return w
}
