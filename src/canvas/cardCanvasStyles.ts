import type { InlineSpan, LineKind, ParsedLine } from './cardMarkdownParse'
import { pal } from './canvasPalette'

// cardCanvasRenderer 的樣式常數與量測半邊(2026-11-01 從 cardCanvasRenderer.ts 拆出來,
// 它貼著 400 行上限)。數字全部對齊 theme-apple.css / App.css 在 Chromium 量到的 computed style,
// 改 DOM 的字級 / 內距時這裡要跟著改,不然跨過 zoom 0.4 整張卡會換一種長相。

// 白板卡字級(2026-10-31 第五輪):h1 16/25.6、h2 15/24、h3 14/22.4;
// 內文 14/23.8(2026-11-01 行高 1.6 → 1.7,段距 0 → 8.4,見 theme-apple.css 同日註解)
// 顏色用 getter 從 canvasPalette 取(2026-11-01 深色模式):呼叫端照樣讀 STYLES.h1.color,
// 切主題後下一次畫就換色,不必到處改
type LineStyle = { fontPx: number; weight: number; lineHeight: number; readonly color: string }
const line = (fontPx: number, weight: number, lineHeight: number, color: () => string): LineStyle => ({
  fontPx,
  weight,
  lineHeight,
  get color() {
    return color()
  },
})
export const STYLES: Record<LineKind, LineStyle> = {
  h1: line(16, 700, 25.6, () => pal().text),
  h2: line(15, 700, 24, () => pal().text),
  h3: line(14, 700, 22.4, () => pal().text),
  p: line(14, 400, 23.8, () => pal().textBody),
  list: line(14, 400, 23.8, () => pal().textBody),
  numbered: line(14, 400, 23.8, () => pal().textBody),
  todo: line(14, 400, 23.8, () => pal().textBody),
  quote: line(14, 400, 23.8, () => pal().textQuote),
  // divider 沒有文字,fontPx 只用來過「縮太遠就不畫」的門檻
  divider: line(14, 400, 23.8, () => pal().divider),
  // 原文區的標題列:不走一般行的繪製,cardCanvasNote 自己畫;這裡只是讓 Record 完整
  sourceHead: line(13, 600, 20.8, () => pal().accentDeep),
}

// 跟 theme-apple.css 的 --ap-font 同一串,斷行點才會跟 DOM 落在同一個字
export const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", "Segoe UI Variable Text", "Segoe UI", "Microsoft JhengHei", sans-serif'
export const MONO_FAMILY = '"SF Mono", Consolas, "Courier New", monospace'
// 對齊 .cardbox-card .cardbox-card-body 的 padding: 18px 22px 20px
export const PADDING_TOP = 18
export const PADDING_BOTTOM = 20
export const PADDING_LEFT = 22
export const PADDING_RIGHT = 22
export const INDENT_PX = 19.6 // 每層 indent 縮排(對齊 .cardbox-edit-li 的 margin-left: 1.4em,14px 字)
// 清單三種在 DOM 都是 .cardbox-edit-li 的 padding-left: 22px,文字一律從 22 起
export const LIST_PREFIX_W = 22
// blockquote:border-left 2px + padding-left 12px
export const QUOTE_PREFIX_W = 14
// 原文格裡的空段落(貼進來的原文常帶空行)DOM 壓成 line-height 0.8 = 11.2px,不佔整行
export const COMPACT_EMPTY_H = 11.2

// measureText 結果快取:key = `${font}|${text}` → width。
// 量測一律在設計座標(fontPx 是 STYLES 的固定字級,不乘 zoom),key 與 zoom 無關,
// 縮放期間全部命中;font 變體只有 kind × bold/italic/code 幾種組合
const measureCache = new Map<string, number>()
// 2026-11-01 5000 → 20000:找路層的標題(cardCanvasWayfinding)逐字量 12px 的字,幾千張卡的
// 中文字集也進這張表;5000 會跟內文的量測互相擠掉,縮放時一直重量。一筆約百位元組,2 MB 以內
const MAX_MEASURE_CACHE = 20000
export function measure(ctx: CanvasRenderingContext2D, text: string, font: string): number {
  const key = `${font}|${text}`
  const cached = measureCache.get(key)
  if (cached !== undefined) return cached
  ctx.font = font
  const w = ctx.measureText(text).width
  if (measureCache.size > MAX_MEASURE_CACHE) {
    // 簡單清空(超過上限就重置;避免 Map 無限長大)
    const keepLast = Math.floor(MAX_MEASURE_CACHE / 2)
    const entries = Array.from(measureCache.entries()).slice(-keepLast)
    measureCache.clear()
    for (const [k, v] of entries) measureCache.set(k, v)
  }
  measureCache.set(key, w)
  return w
}

// 只查不量:灰線模型(cardCanvasGreek)要的寬度幾乎都是 wrapSpans 量過的字串,查不到的呼叫端退回
// 逐字加總(那些字也都量過),第一次進視口就不會為了灰線再開幾千次 measureText
export function measureCached(text: string, font: string): number | undefined {
  return measureCache.get(`${font}|${text}`)
}

// 段距:p 的 margin 0.6em × 14px(theme-apple.css 的 --cb-para-gap)
export const PARA_GAP = 8.4

// 每個區塊的上下 margin,對齊 DOM CSS(theme-apple.css):h1 margin 0 0 4px;h2 / h3 margin 0.4em 0 0;
// 段落上下各 PARA_GAP;blockquote 是 App.css 的 margin 0.5em 0 + padding 2px 0,量出來上下各 9px。
// 原文格的空段落(compactEmpty)margin 是負的段距,跟相鄰段落的正段距抵銷成 0
export function blockMargins(line: ParsedLine, compactEmpty: boolean): { top: number; bottom: number } {
  switch (line.kind) {
    case 'h1':
      return { top: 0, bottom: 4 }
    case 'h2':
      return { top: 6, bottom: 0 }
    case 'h3':
      return { top: 5.6, bottom: 0 }
    case 'quote':
      return { top: 9, bottom: 9 }
    case 'p':
      if (compactEmpty && line.spans.length === 0) return { top: -PARA_GAP, bottom: -PARA_GAP }
      return { top: PARA_GAP, bottom: PARA_GAP }
    default:
      return { top: 0, bottom: 0 }
  }
}

// CSS 的 margin 合併:相鄰兩個垂直 margin 不相加,取正的最大加負的最小。
// 格子裡第一塊的上距、最後一塊的下距 DOM 都歸零,呼叫端不會對它們呼叫這個
export function collapseMargins(a: number, b: number): number {
  return Math.max(a, b, 0) + Math.min(a, b, 0)
}

// 用 measureText 算 span 在指定 font 下的真實寬度。
// 粗體在 DOM 是 strong { font-weight: 600 }(量過),標題本身 700 就維持 700
export function spanFont(span: InlineSpan, baseWeight: number, fontPx: number): string {
  const weight = span.bold ? Math.max(600, baseWeight) : baseWeight
  const family = span.code ? MONO_FAMILY : FONT_FAMILY
  const italic = span.italic ? 'italic ' : ''
  return `${italic}${weight} ${fontPx}px ${family}`
}

// 不畫、只算 prefix 會佔掉的寬度(設計 px)。常數要跟 drawLinePrefix 的回傳值一致,
// layout 靠它決定每行的斷行寬度
export function prefixWidth(ctx: CanvasRenderingContext2D, line: ParsedLine, fontPx: number): number {
  switch (line.kind) {
    case 'list':
    case 'todo':
      return LIST_PREFIX_W
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      return Math.max(LIST_PREFIX_W, measure(ctx, marker, `400 ${fontPx}px ${FONT_FAMILY}`) + 4)
    }
    case 'quote':
      return QUOTE_PREFIX_W
    default:
      return 0
  }
}
