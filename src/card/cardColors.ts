// 卡片配色的唯一來源:右鍵選單 / 卡片工具列 / 多選工具列三處共用。
// 「無色」放第一個讓使用者退回預設;色票跟 SECTION_COLORS 同套
export const CARD_COLORS = [
  null, // 無色
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#0f0f17', // black
] as const

export type CardColor = (typeof CARD_COLORS)[number]

// 卡片淡染底色:accent 22% + 白 78%。
// DOM(CardView)用 CSS `color-mix(in srgb, accent 22%, white)`;canvas 2D 的 fillStyle
// 不吃 color-mix,這裡手算同一組 sRGB 通道混色(color-mix in srgb 就是通道線性混,肉眼一致),
// 讓遠景 canvas 層跟近景 DOM 層上色一致(拉遠也看得到卡片顏色)。
export function cardBgFill(accent: string | null | undefined): string {
  if (!accent) return '#ffffff'
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent.trim())
  if (!m) return '#ffffff'
  const mix = (hex: string) => Math.round(parseInt(hex, 16) * 0.22 + 255 * 0.78)
  return `rgb(${mix(m[1])}, ${mix(m[2])}, ${mix(m[3])})`
}

// 草稿卡的紙色:比白紙灰一點、比畫布底(#f5f5f7)亮一點點,靠虛線框跟「草稿」小字認,
// 不靠底色硬區分(底色差太多會搶掉卡片內容)。DOM 與 canvas 兩邊共用
export const DRAFT_PAPER = '#f8f8f6'
export const DRAFT_BORDER = '#c4c7cd'
// 完成卡的左側色條:3px 深色(多米 2026-09-12),近景 inset shadow、遠景 canvas 各畫一次
export const DONE_EDGE = '#2a2d33'
export const DONE_EDGE_W = 3
