import { isForcedColors, pal } from '../canvas/canvasPalette'

// 卡片配色的唯一來源:右鍵選單 / 卡片工具列 / 多選工具列三處共用。
// 「無色」放第一個讓使用者退回預設。
// 2026-11-01 多米:原本是紅橙黃綠藍紫黑七顆正色(Tailwind 500 系),跟藕荷主色與蘋果風
// 的淡色面板不是同一套;換成壓低飽和度、跟主色同調的七顆。淡染 22% 後都是一組紙色。
// 舊卡存的是色碼,不受影響,只是色票上不會再有「選中」的那顆
export const CARD_COLORS = [
  null, // 無色
  '#8b5a71', // 藕荷(主色)
  '#c0665c', // 赭紅
  '#c99a4b', // 杏黃
  '#6f9066', // 苔綠
  '#5f84a3', // 青藍
  '#7f6ea6', // 紫灰
  '#4a4a55', // 墨
] as const

export type CardColor = (typeof CARD_COLORS)[number]

// 卡片淡染底色:accent 22% + 卡片底色(淺色白、深色 #232326)78%。
// DOM(CardView)用 CSS `color-mix(in srgb, accent 22%, var(--ap-surface))`;canvas 2D 的 fillStyle
// 不吃 color-mix,這裡手算同一組 sRGB 通道混色(color-mix in srgb 就是通道線性混,肉眼一致),
// 讓遠景 canvas 層跟近景 DOM 層上色一致(拉遠也看得到卡片顏色)。底色跟著 canvasPalette 換主題
function mixOnto(accent: string, base: readonly [number, number, number]): string | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent.trim())
  if (!m) return null
  const ch = (hex: string, i: number) => Math.round(parseInt(hex, 16) * 0.22 + base[i] * 0.78)
  return `rgb(${ch(m[1], 0)}, ${ch(m[2], 1)}, ${ch(m[3], 2)})`
}

export function cardBgFill(accent: string | null | undefined): string {
  const p = pal()
  if (!accent || isForcedColors()) return p.cardFill
  return mixOnto(accent, p.surfaceRgb) ?? p.cardFill
}

// 原文格 / 問題模組的底色(多米 11-01:改卡片顏色要整張都改,不能只改上半部)。
// 沒上色的卡用 CSS 的 --ap-surface-2(canvas 那邊是 srcPaper);上了色的卡跟底色同一個公式,
// 只是底換成 surface-2 —— 跟卡片底色差一階,三格照樣分得出來,又是同一個色系。
// DOM 用 `color-mix(in srgb, accent 22%, var(--ap-surface-2))`,canvas 用這支算出同一個 rgb
export function sourcePaneFill(accent: string | null | undefined): string | null {
  if (!accent || isForcedColors()) return null
  return mixOnto(accent, pal().surface2Rgb)
}
