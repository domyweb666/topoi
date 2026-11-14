import type { InlineSpan, LineKind, ParsedLine } from './cardMarkdownParse'
import { pal } from './canvasPalette'

// cardCanvasRenderer 的樣式常數與量測半邊(2026-11-01 從 cardCanvasRenderer.ts 拆出來,
// 它貼著 400 行上限)。數字全部對齊 theme-apple.css / App.css 在 Chromium 量到的 computed style,
// 改 DOM 的字級 / 內距時這裡要跟著改,不然跨過 zoom 0.4 整張卡會換一種長相。

// 白板卡字級(2026-11-02 照網站文章頁規格的手機那組,見 theme-apple.css 同日註解):
// h1 33/46.2、h2 24/33.6、h3 21/31.5;內文 17/30.6,段距 22.1(1.3em),清單每項下距 10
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
  h1: line(33, 700, 46.2, () => pal().text),
  h2: line(24, 700, 33.6, () => pal().text),
  h3: line(21, 700, 31.5, () => pal().text),
  p: line(17, 400, 30.6, () => pal().textBody),
  list: line(17, 400, 30.6, () => pal().textBody),
  numbered: line(17, 400, 30.6, () => pal().textBody),
  todo: line(17, 400, 30.6, () => pal().textBody),
  quote: line(17, 400, 30.6, () => pal().textQuote),
  // divider 沒有文字,fontPx 只用來過「縮太遠就不畫」的門檻
  divider: line(17, 400, 30.6, () => pal().divider),
  // 原文區的標題列:不走一般行的繪製,cardCanvasNote 自己畫;這裡只是讓 Record 完整
  sourceHead: line(13, 600, 23.4, () => pal().accentDeep),
  // 問題(.cardbox-question):沒答的字重 500,掃一眼就知道哪幾條還掛著
  question: line(17, 500, 30.6, () => pal().textBody),
  // 子問題:一條細左線的補充說明,字小一號、顏色退一階
  subQuestion: line(14, 500, 22.4, () => pal().text2),
}

// 問題列(.cardbox-question,2026-11-02 量):上下內距各 12(2026-11-14 設計代號 11 → 12)、文字從列左 36 起;
// 答過的列底下多一列卡片小標籤(33.1)。圓章 24×24,頂在行頂往下 1
export const QUESTION_PAD_Y = 12
export const QUESTION_PREFIX_W = 36
// 右邊也留 36(「拖到卡片上當答案」那顆小圖示的位置),斷行寬度要一起扣
export const QUESTION_PAD_RIGHT = 36
export const QUESTION_ANSWER_H = 33.1

// 跟 theme-apple.css 的 --ap-font 同一串,斷行點才會跟 DOM 落在同一個字
export const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", "Segoe UI Variable Text", "Segoe UI", "Microsoft JhengHei", sans-serif'
export const MONO_FAMILY = '"SF Mono", Consolas, "Courier New", monospace'
// 對齊 .cardbox-card .cardbox-card-body 的 padding(2026-11-14 收成設計代號:18 22 20 → 20 24 20)
export const PADDING_TOP = 20
export const PADDING_BOTTOM = 20
export const PADDING_LEFT = 24
export const PADDING_RIGHT = 24
export const INDENT_PX = 23.8 // 每層 indent 縮排(對齊 .cardbox-edit-li 的 margin-left: 1.4em,17px 字)
// 子問題:縮排是 14px 字的 1.4em(19.6,不是上面照 17px 算的 23.8),
// 再 2px 左線 + 16 內距(2026-11-14 14 → 16),文字在列左 37.6;上下內距 2、下距 4
export const SUBQ_INDENT = 19.6
export const SUBQ_PREFIX_W = SUBQ_INDENT + 18 - INDENT_PX
export const SUBQ_PAD_Y = 2
const SUBQ_GAP = 4
// 清單三種在 DOM 都是 .cardbox-edit-li 的 padding-left(2026-11-14 22 → 24),文字一律從 24 起
export const LIST_PREFIX_W = 24
// 清單圓點的圓心 y(行頂往下):對齊 .cardbox-edit-li::before 的 top 11 + 半徑 4
export const BULLET_CY = 15
// 清單每項的下距(.cardbox-edit-li 的 margin-bottom)
export const LIST_GAP = 10
// blockquote:border-left 2px + padding-left 12px
export const QUOTE_PREFIX_W = 14
// 原文格裡的空段落(貼進來的原文常帶空行)DOM 壓成 line-height 0.8 = 13.6px(17px 字),不佔整行
export const COMPACT_EMPTY_H = 13.6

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

// 字在行框裡的位置(2026-11-02):CSS 把字的內容區(字型的 ascent + descent)放在行框正中間,
// 上下各留半個行距。以前 canvas 用 textBaseline 'top' 從行框頂端畫,整行字比 DOM 高半個行距多
// (17px 內文 9px、33px 標題 10px,scripts/feel-probes/near-text.mjs 量)。改成算出基線、用 alphabetic 畫。
// 跟找路層標題的 titleBaselineOffset 同一個算法:fontBoundingBox 是整個字型的量,跟哪個字無關
export type FontBox = { ascent: number; descent: number }
const fontBoxCache = new Map<string, FontBox>()
export function fontBox(ctx: CanvasRenderingContext2D, font: string): FontBox {
  const hit = fontBoxCache.get(font)
  if (hit) return hit
  ctx.font = font
  // fontBoundingBox 是「從目前的 textBaseline 量起」:停在 'top' 時 ascent 幾乎是 0,
  // 一定要先切回 alphabetic 再量(第一版沒切,哪個字型剛好在 'top' 時量到就整行往上跑)
  const prev = ctx.textBaseline
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText('字')
  ctx.textBaseline = prev
  const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? '16')
  // 沒有 fontBoundingBox 的環境(測試的假 canvas)退回常見的 ascent 0.9em / descent 0.25em
  const box = {
    ascent: Number.isFinite(m.fontBoundingBoxAscent) ? m.fontBoundingBoxAscent : px * 0.9,
    descent: Number.isFinite(m.fontBoundingBoxDescent) ? m.fontBoundingBoxDescent : px * 0.25,
  }
  fontBoxCache.set(font, box)
  return box
}

// 行框頂在 lineTop、行高 lineHeight 時,font 這個字的基線 y
export function baselineIn(ctx: CanvasRenderingContext2D, font: string, lineTop: number, lineHeight: number): number {
  const b = fontBox(ctx, font)
  return lineTop + (lineHeight - b.ascent - b.descent) / 2 + b.ascent
}

// 只查不量:灰線模型(cardCanvasGreek)要的寬度幾乎都是 wrapSpans 量過的字串,查不到的呼叫端退回
// 逐字加總(那些字也都量過),第一次進視口就不會為了灰線再開幾千次 measureText
export function measureCached(text: string, font: string): number | undefined {
  return measureCache.get(`${font}|${text}`)
}

// 段距:p 的 margin 1.3em × 17px(theme-apple.css 的 --cb-para-gap)
export const PARA_GAP = 22.1

// 每個區塊的上下 margin,對齊 DOM CSS(theme-apple.css):h1 margin 0 0 4px;h2 1.6em / 0.7em(24px 字);
// h3 1.4em / 0.9em(21px 字);段落上下各 PARA_GAP;清單每項下距 LIST_GAP;
// blockquote 是 App.css 的 margin 0.5em 0 + padding 2px 0,17px 字下上下各 10.5px。
// 原文格的空段落(compactEmpty)margin 是負的段距,跟相鄰段落的正段距抵銷成 0
export function blockMargins(line: ParsedLine, compactEmpty: boolean): { top: number; bottom: number } {
  switch (line.kind) {
    case 'h1':
      return { top: 0, bottom: 4 }
    case 'h2':
      return { top: 38.4, bottom: 16.8 }
    case 'h3':
      return { top: 29.4, bottom: 18.9 }
    case 'quote':
      return { top: 10.5, bottom: 10.5 }
    case 'list':
    case 'numbered':
    case 'todo':
      return { top: 0, bottom: LIST_GAP }
    // DOM 的問題列是 padding 不是 margin,不會合併。這裡把「這列下內距 + 下一列上內距」整段放進下距
    // (下一列假設是問題,上內距 11);下一列是子問題時,它的上距 -9 跟這段合併成 11 + 2。
    // 第一列的上內距由畫問題模組的人自己加(cardCanvasQa.qaListTop)
    case 'question':
      return { top: 0, bottom: QUESTION_PAD_Y * 2 + (line.checked ? QUESTION_ANSWER_H : 0) }
    case 'subQuestion':
      return { top: SUBQ_PAD_Y - QUESTION_PAD_Y, bottom: SUBQ_PAD_Y + SUBQ_GAP + QUESTION_PAD_Y }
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
    case 'question':
      return QUESTION_PREFIX_W
    case 'subQuestion':
      return SUBQ_PREFIX_W
    default:
      return 0
  }
}
