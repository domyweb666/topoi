import { systemColor, useThemeStore } from '../app/themeStore'
import { canvasSelectColor } from '../app/accentStore'

// canvas 層的色票(2026-11-01 深色模式):canvas 2D 讀不到 CSS 變數,這裡放跟
// theme-apple.css 的 :root / :root[data-theme='dark'] 同一組值。改那邊的代號要回來改這裡,
// 不然拉遠拉近(DOM ↔ canvas)會換一種顏色。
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
  backlinkBg: string
  link: string
  structure: string
  labelBg: string
  labelBorder: string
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
}

const LIGHT: CanvasPalette = {
  surfaceRgb: [255, 255, 255],
  surface2Rgb: [250, 250, 250],
  cardFill: '#ffffff',
  cardStroke: '#e8e8ed',
  draftPaper: '#f8f8f6',
  draftBorder: '#b6b6b8',
  text: '#1d1d1f',
  textBody: '#3a3a3c',
  textQuote: '#5b5b6b',
  textMuted: '#86868b',
  divider: '#c9cdd4',
  greekBar: 'rgba(60, 60, 67, 0.26)',
  greekHead: 'rgba(29, 29, 31, 0.48)',
  codeBg: '#f3f4f6',
  todoBox: '#9ca3af',
  hrLine: '#c8c8d0',
  accent: '#8b5a71',
  accentDeep: '#6e4459',
  accentBg: 'rgba(139, 90, 113, 0.12)',
  backlinkBg: 'rgba(139, 90, 113, 0.10)',
  link: '#8e8e93',
  structure: 'rgba(139, 90, 113, 0.5)',
  labelBg: 'rgba(255, 255, 255, 0.92)',
  labelBorder: 'rgba(139, 90, 113, 0.35)',
  srcPaper: '#fbfaf8',
  noteBand: 'rgba(0, 0, 0, 0)', // = --cb-note-band(2026-11-02 改透明)
  srcHeadBand: 'rgba(139, 90, 113, 0.12)',
  border: 'rgba(60, 60, 67, 0.14)',
  srcBorder: '#e2e4e2',
  qaBg: '#fafafa',
  qaBar: '#e2d8dc',
  onAccent: '#ffffff',
  qaMarkLine: '#c3b1b9',
  qaMarkText: '#6e5a63',
  qaMarkFill: '#8b5a71',
  qaRowBg: 'rgba(139, 90, 113, 0.06)',
  qaRefBg: '#ece2e7',
  text2: '#636366',
  danger: '#d70015',
  dangerBg: '#fdecee',
  dotRgb: '212, 212, 218',
  // 小地圖的卡片:灰色實心塊(2026-11-02 照展示圖,推翻 05-11 的白紙細邊)
  minimapBg: '#c9c9ce',
  minimapBorder: '#c9c9ce',
  minimapView: 'rgba(139, 90, 113, 0.12)',
}

const DARK: CanvasPalette = {
  surfaceRgb: [35, 35, 38],
  surface2Rgb: [28, 28, 31],
  cardFill: '#232326',
  cardStroke: '#3a3a3e',
  draftPaper: '#2a2a2d',
  draftBorder: '#5a5a60',
  text: '#f2f2f5',
  textBody: '#d4d4d8',
  textQuote: '#aeaeb2',
  textMuted: '#98989d',
  divider: '#4a4a50',
  greekBar: 'rgba(235, 235, 245, 0.22)',
  greekHead: 'rgba(242, 242, 245, 0.5)',
  codeBg: '#2c2c30',
  todoBox: '#7c7c84',
  hrLine: '#4a4a50',
  accent: '#d39bb5', // 深底上的線與字用亮一階的藕荷(= --cb-accent-text)
  accentDeep: '#e6bfd0',
  accentBg: 'rgba(148, 98, 122, 0.24)',
  backlinkBg: 'rgba(148, 98, 122, 0.22)',
  link: '#6c6c72', // = 深色的 --ap-text-3,SVG 連線(LinkRenderer)用同一個
  structure: 'rgba(211, 155, 181, 0.5)',
  labelBg: 'rgba(40, 40, 43, 0.92)',
  labelBorder: 'rgba(211, 155, 181, 0.4)',
  srcPaper: '#1c1c1f',
  noteBand: 'rgba(0, 0, 0, 0)',
  srcHeadBand: 'rgba(148, 98, 122, 0.24)',
  border: 'rgba(235, 235, 245, 0.14)',
  srcBorder: '#3a3a3e',
  qaBg: '#1c1c1f',
  qaBar: '#3a3037',
  onAccent: '#ffffff',
  qaMarkLine: '#674958',
  qaMarkText: '#c4a8b5',
  qaMarkFill: '#94627a',
  qaRowBg: 'rgba(139, 90, 113, 0.06)',
  qaRefBg: '#45363f',
  text2: '#aeaeb2',
  danger: '#ff6b62',
  dangerBg: 'rgba(255, 69, 58, 0.16)',
  dotRgb: '82, 82, 90',
  minimapBg: '#4a4a50',
  minimapBorder: '#4a4a50',
  minimapView: 'rgba(211, 155, 181, 0.14)',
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
    backlinkBg: bg,
    link: fg,
    structure: hi,
    labelBg: bg,
    labelBorder: fg,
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
