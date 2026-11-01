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

// 原文格 / 問題模組的底色(多米 11-01:改卡片顏色要整張都改,不能只改上半部)。
// 沒上色的卡用 CSS 的 --ap-surface-2(#fafafa,canvas 那邊是 SRC_PAPER);上了色的卡跟底色同一個公式,
// 只是白換成 #fafafa —— 比卡片底色深一階,三格照樣分得出來,又是同一個色系。
// DOM 用 `color-mix(in srgb, accent 22%, var(--ap-surface-2))`,canvas 用這支算出同一個 rgb
const srcFillCache = new Map<string, string | null>()
export function sourcePaneFill(accent: string | null | undefined): string | null {
  if (!accent) return null
  const hit = srcFillCache.get(accent)
  if (hit !== undefined) return hit
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent.trim())
  const mix = (hex: string) => Math.round(parseInt(hex, 16) * 0.22 + 250 * 0.78)
  const fill = m ? `rgb(${mix(m[1])}, ${mix(m[2])}, ${mix(m[3])})` : null
  srcFillCache.set(accent, fill)
  return fill
}

// 草稿卡的紙色:比白紙灰一點、比畫布底(#f5f5f7)亮一點點,靠虛線框跟「草稿」小字認,
// 不靠底色硬區分(底色差太多會搶掉卡片內容)。DOM 與 canvas 兩邊共用
export const DRAFT_PAPER = '#f8f8f6'
export const DRAFT_BORDER = '#b6b6b8' // = App.css 草稿虛線的 color-mix(--ap-text-3 65%, white)
