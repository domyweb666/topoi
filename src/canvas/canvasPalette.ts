import { useThemeStore } from '../app/themeStore'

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
  noteBand: 'rgba(139, 90, 113, 0.07)',
  srcHeadBand: 'rgba(139, 90, 113, 0.12)',
  border: 'rgba(60, 60, 67, 0.14)',
  srcBorder: '#e2e4e2',
  dotRgb: '212, 212, 218',
  minimapBg: '#ffffff',
  minimapBorder: '#d0d4dc',
  minimapView: 'rgba(139, 90, 113, 0.10)',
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
  noteBand: 'rgba(148, 98, 122, 0.14)',
  srcHeadBand: 'rgba(148, 98, 122, 0.24)',
  border: 'rgba(235, 235, 245, 0.14)',
  srcBorder: '#3a3a3e',
  dotRgb: '82, 82, 90',
  minimapBg: '#232326',
  minimapBorder: '#3a3a3e',
  minimapView: 'rgba(211, 155, 181, 0.14)',
}

export function pal(): CanvasPalette {
  return useThemeStore.getState().resolved === 'dark' ? DARK : LIGHT
}
