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

// <mark> 的排版樣式(編輯器 renderLeaf 與預覽 MarkdownView 共用一份)。
// 左右各 2px 內距讓底色不緊貼字,再用等量負 margin 抵銷回去 —— 佔位寬度 0 差異。
// 為什麼要抵銷:中文可以在任意字之間斷行,每畫一段螢光就多吃 4px 寬,
// 畫個幾段整段就重排多出一行;useEditorAutoFit 又會把新高度寫回 placement,
// 於是「畫個重點卡片就變高一點」而且高度存下來了。
export const HIGHLIGHT_MARK_STYLE = {
  padding: '0 2px',
  margin: '0 -2px',
  borderRadius: 2,
} as const
