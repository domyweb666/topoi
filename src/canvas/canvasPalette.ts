import { systemColor, useThemeStore } from '../app/themeStore'
import { canvasSelectColor } from '../app/accentStore'
import { desktopTokens } from '../design/desktopTokens'

// canvas 層的色票(2026-11-01 深色模式):canvas 2D 讀不到 CSS 變數,拉遠拉近(DOM ↔ canvas)
// 要同一個顏色。有 CSS 代號的(2026-11-14 起)直接讀 domy-design 產生的 desktopTokens,
// 跟 DOM 那邊同一份來源,不用再手抄;寫死的是 canvas 自己才有的色(點陣、小地圖、灰線),
// 還有藕記自己的問題集色(對應 App.css 開頭的 --cb-qa-*,改那邊要回來改這裡)。
// 每次畫都從 pal() 取,不快取 —— 切主題時 CanvasLayer 訂 themeStore 重畫一次就換好。

export type CanvasPalette = {
  surfaceRgb: readonly [number, number, number] // --ap-surface,卡片上色的混色底
  surface2Rgb: readonly [number, number, number] // --ap-surface-2,原文格上色的混色底
  cardFill: string
  cardStroke: string
  draftPaper: string
  draftBorder: string
  text: string // h1–h3、標題
  textBody: string // 內文
  textQuote: string
  textMuted: string // 角標的次要字
  divider: string
  greekBar: string
  greekHead: string
  codeBg: string
  todoBox: string
  hrLine: string
  accent: string
  accentDeep: string
  accentBg: string
  cardRule: string // 標題格底下那條藕荷抬頭線(cardIndex.css 的 --cb-card-rule:--cb-accent 35%)
  link: string
  srcPaper: string
  noteBand: string // --cb-note-band
  srcHeadBand: string // 原文標題列底
  border: string // --ap-border
  srcBorder: string
  qaBg: string // 問題模組底(--ap-surface-2,2026-11-02)
  qaBar: string // 問題模組進度條的軌道、子問題的左線(--cb-qa-bar)
  onAccent: string // 藕荷實心圓章上的號碼(--ap-text-on-color)
  qaMarkLine: string // 沒答的圓章框(--cb-qa-mark-line)
  qaMarkText: string // 沒答的圓章號碼(--cb-qa-mark-text)
  qaMarkFill: string // 答過的圓章底(--cb-accent,深色下跟 accent 不同)
  qaRowBg: string // 答過那一列的淡底
  qaRefBg: string // 答案卡小標籤的底(--cb-qa-ref-bg)
  text2: string // 子問題的字(--ap-text-2)
  danger: string // 找不到答案卡的小標籤(--ap-danger)
  dangerBg: string
  dotRgb: string // 點陣底,alpha 由 DotGridLayer 依縮放給
  minimapBg: string
  minimapBorder: string
  minimapView: string
  placeBg: string // 鳥瞰地名膠囊的底(--ap-surface 九成不透明,設計稿 Birdseye.dc.html 的 .place)
  pin: string // 「上次在這裡寫卡」的圖釘與膠囊(--cb-accent 實心)
}

const L = desktopTokens.neutral.light
const D = desktopTokens.neutral.dark
const LT = desktopTokens.themes.plum.light
const DT = desktopTokens.themes.plum.dark

function rgbHex(hex: string): readonly [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function alphaOf(hex: string, a: number): string {
  const [r, g, b] = rgbHex(hex)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

const LIGHT: CanvasPalette = {
  surfaceRgb: rgbHex(L.surface),
  surface2Rgb: rgbHex(L.surface2),
  cardFill: L.surface,
  cardStroke: '#e8e8ed',
  draftPaper: L.draftPaper,
  draftBorder: '#b6b6b8',
  text: L.text,
  textBody: L.textBody,
  textQuote: '#5b5b6b',
  textMuted: '#86868b',
  divider: '#c9cdd4',
  greekBar: 'rgba(60, 60, 67, 0.26)',
  greekHead: 'rgba(29, 29, 31, 0.48)',
  codeBg: '#f3f4f6',
  todoBox: '#9ca3af',
  hrLine: '#c8c8d0',
  accent: LT.accentText,
  accentDeep: LT.accentDeep,
  accentBg: LT.accentBg,
  cardRule: alphaOf(LT.accent, 0.35),
  link: L.text3,
  srcPaper: '#fbfaf8',
  noteBand: 'rgba(0, 0, 0, 0)', // = --cb-note-band(2026-11-02 改透明)
  srcHeadBand: LT.accentBg,
  border: L.border,
  srcBorder: '#e2e4e2',
  qaBg: L.surface2,
  qaBar: '#e2d8dc',
  onAccent: L.textOnColor,
  qaMarkLine: '#c3b1b9',
  qaMarkText: '#6e5a63',
  qaMarkFill: LT.accent,
  qaRowBg: 'rgba(139, 90, 113, 0.06)',
  qaRefBg: '#ece2e7',
  text2: L.text2,
  danger: L.danger,
  dangerBg: L.dangerBg,
  dotRgb: '212, 212, 218',
  // 小地圖的卡片:灰色實心塊(2026-11-02 照展示圖,推翻 05-11 的白紙細邊)
  minimapBg: '#c9c9ce',
  minimapBorder: '#c9c9ce',
  minimapView: 'rgba(139, 90, 113, 0.12)',
  placeBg: alphaOf(L.surface, 0.92),
  pin: LT.accent,
}

const DARK: CanvasPalette = {
  surfaceRgb: rgbHex(D.surface),
  surface2Rgb: rgbHex(D.surface2),
  cardFill: D.surface,
  cardStroke: '#3a3a3e',
  draftPaper: D.draftPaper,
  draftBorder: '#5a5a60',
  text: D.text,
  textBody: D.textBody,
  textQuote: '#aeaeb2',
  textMuted: '#98989d',
  divider: '#4a4a50',
  greekBar: 'rgba(235, 235, 245, 0.22)',
  greekHead: 'rgba(242, 242, 245, 0.5)',
  codeBg: '#2c2c30',
  todoBox: '#7c7c84',
  hrLine: '#4a4a50',
  accent: DT.accentText, // 深底上的線與字用亮一階的藕荷
  accentDeep: DT.accentDeep,
  accentBg: DT.accentBg,
  cardRule: alphaOf(DT.accent, 0.35),
  link: D.text3, // SVG 連線(LinkRenderer)用同一個
  srcPaper: '#1c1c1f',
  noteBand: 'rgba(0, 0, 0, 0)',
  srcHeadBand: DT.accentBg,
  border: D.border,
  srcBorder: '#3a3a3e',
  qaBg: D.surface2,
  qaBar: '#3a3037',
  onAccent: D.textOnColor,
  qaMarkLine: '#674958',
  qaMarkText: '#c4a8b5',
  qaMarkFill: DT.accent,
  qaRowBg: 'rgba(139, 90, 113, 0.06)',
  qaRefBg: '#45363f',
  text2: D.text2,
  danger: D.danger,
  dangerBg: D.dangerBg,
  dotRgb: '82, 82, 90',
  minimapBg: '#4a4a50',
  minimapBorder: '#4a4a50',
  minimapView: 'rgba(211, 155, 181, 0.14)',
  placeBg: alphaOf(D.surface, 0.92),
  pin: DT.accent,
}

// Windows 對比主題:DOM 由瀏覽器強制換成系統色,canvas 的像素管不到,不換的話拉遠那一層
// 會是整個畫面唯一保留原色的地方。直接拿系統色(Canvas / CanvasText / GrayText / Highlight)
// 當色票;上色的淡染一律不畫(對比主題本來就拿掉品牌色,W3-5 失效 3)
// 快取鑰匙是 themeStore 的 forcedKey(系統色指紋):對比主題之間切換,指紋一變就重建
let forcedCache: { key: string; palette: CanvasPalette } | null = null

function rgbOf(c: string): [number, number, number] {
  const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(c)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]
}

function buildForced(): CanvasPalette {
  const bg = systemColor('Canvas')
  const fg = systemColor('CanvasText')
  const gray = systemColor('GrayText')
  const hi = systemColor('Highlight')
  return {
    surfaceRgb: rgbOf(bg),
    surface2Rgb: rgbOf(bg),
    cardFill: bg,
    cardStroke: fg,
    draftPaper: bg,
    draftBorder: fg,
    text: fg,
    textBody: fg,
    textQuote: fg,
    textMuted: gray,
    divider: gray,
    greekBar: fg, // 灰線代表文字,用文字色;GrayText 是「停用」,黑底對比主題裡是綠色
    greekHead: fg,
    codeBg: bg,
    todoBox: fg,
    hrLine: gray,
    accent: hi,
    accentDeep: fg,
    accentBg: bg,
    cardRule: fg,
    link: fg,
    srcPaper: bg,
    noteBand: bg,
    srcHeadBand: bg,
    border: fg,
    srcBorder: fg,
    qaBg: bg,
    qaBar: fg,
    onAccent: bg,
    qaMarkLine: fg,
    qaMarkText: fg,
    qaMarkFill: hi,
    qaRowBg: bg,
    qaRefBg: bg,
    text2: fg,
    danger: fg,
    dangerBg: bg,
    dotRgb: rgbOf(gray).join(', '),
    minimapBg: bg,
    minimapBorder: fg,
    minimapView: bg,
    placeBg: bg,
    pin: hi,
  }
}

export function pal(): CanvasPalette {
  const t = useThemeStore.getState()
  if (t.forced) {
    // 系統色在切對比主題時會變(水色 / 沙漠 / 黃昏 / 夜空)。同在對比主題下換另一組,
    // matchMedia 不會通知,靠 themeStore 在視窗拿回焦點時重比指紋(2026-11-02)
    if (forcedCache?.key !== t.forcedKey) forcedCache = { key: t.forcedKey, palette: buildForced() }
    return forcedCache.palette
  }
  forcedCache = null
  return t.resolved === 'dark' ? DARK : LIGHT
}

// 互動色(2026-11-01):選取框、滑過框、選中的連線、小地圖視框跟 Windows 強調色,
// 跟 DOM 那邊的 --ap-accent 一致;卡片裡的東西(列表圓點、原文標題、徽章)照舊用 accent(藕荷)。
// 對比主題下一律 Highlight
export function selectColor(): string {
  if (useThemeStore.getState().forced) return pal().accent
  return canvasSelectColor() ?? pal().accent
}

export function isForcedColors(): boolean {
  return useThemeStore.getState().forced
}
