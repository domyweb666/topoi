import type { HighlightColor } from './types'

// 5 種螢光底色;預設 green(對齊 Cardbox 主視覺色),其他 4 色給使用者選
// 顏色都選柔和飽和度,在白底卡片上不刺眼又看得出區別
export const HIGHLIGHT_BG: Record<HighlightColor, string> = {
  green: '#cbecdc',
  yellow: '#fff59d',
  blue: '#cfe5ff',
  pink: '#fecdd3',
  orange: '#fed7aa',
}

// markdown 短碼(parser / serializer 用)
export const HIGHLIGHT_CODE: Record<HighlightColor, string> = {
  green: 'g',
  yellow: 'y',
  blue: 'b',
  pink: 'p',
  orange: 'o',
}

export const HIGHLIGHT_FROM_CODE: Record<string, HighlightColor> = {
  g: 'green',
  y: 'yellow',
  b: 'blue',
  p: 'pink',
  o: 'orange',
}

export const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = 'green'
