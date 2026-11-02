// 找路層的卡片標題:挑哪一行當標題、斷成幾行、量字寬、基線放哪、畫出來(2026-11-02 從
// cardCanvasWayfinding 拆出來)。滑過標題(HoverTitle)也用這裡的取標題
import type { Card } from '../store/cardStore'
import { firstLineTitle } from '../card/firstLineTitle'
import { getParsedLines } from './cardMarkdownParse'
import { useUiStore } from '../store/uiStore'
import { FONT_FAMILY, STYLES, baselineIn } from './cardCanvasStyles'
import { pal } from './canvasPalette'

// 找路卡片標題的最小字級。11-01 定 12(Windows 規範的最小字級,也剛好是舊 DOM 標題 16 × 0.75);
// 2026-11-02 完整卡片門檻改成 30% 後,DOM 的 h1 在交界處是 33 × 0.3 ≈ 10px,canvas 還畫 12 的話跨過去標題縮 2px。
// 多米選降到 10 對齊交界(低於 Windows 的 12px 下限,DECISIONS.md 同日)
export const TITLE_PX = 10

// 卡片自己的標題字級跟著 zoom 走(33 × zoom),縮到 TITLE_PX 為止(2026-11-02):完整卡片門檻在 30% 以上時,
// 交界處兩邊的標題一樣大(門檻 75% 時兩邊約 25px、30% 時約 10px);門檻設得比 30% 低,canvas 停在 10px、DOM 更小。
// 行高與字重照 DOM 的 h1(行高比例、700),交界處兩邊的行框一樣高,兩行標題的行距也接得上。
// 取整數 px:交界附近最多十幾種字級,量字 / 斷行 / 基線的快取照字級分開存,不會每個 zoom 刻度都重量
export type TitleMetrics = { px: number; lineH: number; font: string }
const titleMetricsCache = new Map<number, TitleMetrics>()
export function titleMetrics(px: number): TitleMetrics {
  let m = titleMetricsCache.get(px)
  if (!m) {
    m = { px, lineH: px * (STYLES.h1.lineHeight / STYLES.h1.fontPx), font: `${STYLES.h1.weight} ${px}px ${FONT_FAMILY}` }
    titleMetricsCache.set(px, m)
  }
  return m
}
// 找路卡片自己的標題字級(螢幕 px,取整數)。availW = 卡片螢幕寬扣掉左右內距。
// 試用「拉遠時放大」(uiStore.titleGrow,2026-11-02 多米:50% 拉到 8% 標題應該越來越大,要比對看看):
// 交界處跟完整卡片一樣大(33 × 門檻),拉遠一點放大一點(× √(門檻 / zoom)),最多 TITLE_GROW_MAX;
// 卡片窄到一行放不下 TITLE_GROW_MIN_CHARS 個字就跟著卡片縮,最小 TITLE_PX
export const TITLE_GROW_MAX = 28
const TITLE_GROW_MIN_CHARS = 4
export function titleOwnPx(zoom: number, availW: number): number {
  const ui = useUiStore.getState()
  if (!ui.titleGrow) return Math.max(TITLE_PX, Math.round(STYLES.h1.fontPx * zoom))
  const t = ui.fullCardZoom
  const grown = Math.min(TITLE_GROW_MAX, STYLES.h1.fontPx * t * Math.sqrt(t / zoom))
  return Math.max(TITLE_PX, Math.round(Math.min(grown, availW / TITLE_GROW_MIN_CHARS)))
}
export function titleMetricsAt(zoom: number, availW: number): TitleMetrics {
  return titleMetrics(titleOwnPx(zoom, availW))
}
// 換層淡入淡出期間(canvasLayerDraw),標題字級從找路卡片的(取整數、最小 TITLE_PX)漸變到完整卡片的(33 × zoom,
// 不取整),toFull 0 → 1。兩端都跟另一層的標題一樣大:拉遠換層在門檻下 7%,完整卡片的標題比 TITLE_PX 還小,
// 不漸變的話跨過去一行十幾個字尾巴差好幾 px。取到 0.1px:淡入淡出才 0.2 秒,快取不會每幀多一個字級
export function titleMetricsToward(zoom: number, availW: number, toFull: number): TitleMetrics {
  const own = titleOwnPx(zoom, availW)
  const px = own + (STYLES.h1.fontPx * zoom - own) * toFull
  return titleMetrics(Math.round(px * 10) / 10)
}
export const TITLE_MAX_LINES = 2
// 試用「拉遠時放大」字變大,一行放得下的字變少,放寬到三行
export function titleMaxLines(): number {
  return useUiStore.getState().titleGrow ? 3 : TITLE_MAX_LINES
}
const ELLIPSIS = '…'

type MeasureText = (text: string) => number

// 把標題切成最多 maxLines 行:逐字累加(中文可在任何字之間斷),最後一行放不下就退到塞得進「…」。
// 純函式,給單元測試;寬度單位跟 measureText 一致(螢幕 px)
export function layoutTitleLines(measureText: MeasureText, title: string, maxW: number, maxLines: number): string[] {
  const chars = Array.from(title.trim())
  if (chars.length === 0 || maxW <= 0 || maxLines <= 0) return []
  const widths = chars.map(measureText)
  const lines: string[] = []
  let start = 0
  while (start < chars.length) {
    let end = start
    let w = 0
    while (end < chars.length && w + widths[end] <= maxW) {
      w += widths[end]
      end++
    }
    // 連一個字都放不下:這行(以及之後)不畫
    if (end === start) return lines
    if (end >= chars.length) {
      lines.push(chars.slice(start, end).join(''))
      return lines
    }
    if (lines.length + 1 < maxLines) {
      lines.push(chars.slice(start, end).join(''))
      start = end
      continue
    }
    const ellW = measureText(ELLIPSIS)
    while (end > start && w + ellW > maxW) {
      end--
      w -= widths[end]
    }
    // 退到一個字都不剩:這行只剩「…」沒有意義。前面還有行就把「…」收到上一行尾巴,沒有就整個不畫
    if (end === start) return ellipsizeLast(measureText, lines, maxW, ellW)
    lines.push(chars.slice(start, end).join('') + ELLIPSIS)
    return lines
  }
  return lines
}

// 最後一行塞不進「字…」時,把上一行截短收「…」;上一行連「字…」都放不下就拿掉,一路往前退
function ellipsizeLast(measureText: MeasureText, lines: string[], maxW: number, ellW: number): string[] {
  while (lines.length > 0) {
    const chars = Array.from(lines[lines.length - 1])
    let w = 0
    for (const ch of chars) w += measureText(ch)
    while (chars.length > 0 && w + ellW > maxW) {
      w -= measureText(chars[chars.length - 1])
      chars.pop()
    }
    if (chars.length > 0) {
      lines[lines.length - 1] = chars.join('') + ELLIPSIS
      return lines
    }
    lines.pop()
  }
  return lines
}

// 當標題用的那一行:第一個有字的行(跳過原文標題列、分隔線、空行),用解析後的 span 文字,
// 所以 **粗體**、==螢光==、[[id|別名]] 都已經剝成純文字。index 是它在 getParsedLines 裡的位置,
// 內文灰線從下一行開始畫,才不會標題下面又多一條同樣的線
type TitleInfo = { text: string; index: number }
const titleCache = new WeakMap<Card, TitleInfo>()

export function wayfindingTitle(card: Card): TitleInfo {
  const hit = titleCache.get(card)
  if (hit) return hit
  const lines = getParsedLines(card)
  let info: TitleInfo | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.kind === 'sourceHead' || line.kind === 'divider' || line.spans.length === 0) continue
    info = { text: line.spans.map((s) => s.text).join('').trim(), index: i }
    break
  }
  if (!info) info = { text: firstLineTitle(card.md).trim(), index: -1 }
  titleCache.set(card, info)
  return info
}

// 標題字寬:每種字級一張表,以字元為 key。不走 measure():它的 key 是「整串 font|字」,縮放時每幀
// 幾百張卡 × 十幾個字都要拼一次一百多字元的字串
const titleCharW = new Map<number, Map<string, number>>()
const MAX_TITLE_CHARS = 20000
export function titleMeasure(ctx: CanvasRenderingContext2D, text: string, px = TITLE_PX): number {
  let table = titleCharW.get(px)
  if (!table) {
    table = new Map()
    titleCharW.set(px, table)
  }
  const hit = table.get(text)
  if (hit !== undefined) return hit
  ctx.font = titleMetrics(px).font
  const w = ctx.measureText(text).width
  if (table.size >= MAX_TITLE_CHARS) table.clear()
  table.set(text, w)
  return w
}

// 斷行結果快取:同卡、同可用寬(取整)、同行數上限 → 同一份。平移時全部命中;縮放時每張卡
// 一幀重算一次,十幾個字的查表,便宜
type TitleLayout = { maxW: number; maxLines: number; px: number; lines: string[] }
const titleLayoutCache = new WeakMap<Card, TitleLayout>()

export function titleLinesFor(
  ctx: CanvasRenderingContext2D,
  card: Card,
  title: string,
  maxW: number,
  maxLines: number,
  px: number,
): string[] {
  const w = Math.round(maxW)
  const hit = titleLayoutCache.get(card)
  if (hit && hit.maxW === w && hit.maxLines === maxLines && hit.px === px) return hit.lines
  const lines = layoutTitleLines((t) => titleMeasure(ctx, t, px), title, w, maxLines)
  titleLayoutCache.set(card, { maxW: w, maxLines, px, lines })
  return lines
}

// 基線在行框裡的位置,照 CSS 排一行字的方式:半行距 + 主字型的 ascent(fontBoundingBox 跟 DOM 的
// line box 用同一份字型度量)。以前用 textBaseline 'top' 貼行框頂,交界處字比 DOM 的 h1 高好幾 px,
// 而且高多少看平台字型。每種字級算一次就好
const titleBaselines = new Map<number, number>()
function titleBaselineOffset(ctx: CanvasRenderingContext2D, tm: TitleMetrics): number {
  const hit = titleBaselines.get(tm.px)
  if (hit !== undefined) return hit
  // 跟近景同一支量法(fontBox 會先把 textBaseline 切回 alphabetic 再量,2026-11-02)
  const base = baselineIn(ctx, tm.font, 0, tm.lineH)
  titleBaselines.set(tm.px, base)
  return base
}

// 標題畫在螢幕座標,y 是第一行行框的頂;基線取整到裝置像素:canvas 的字不跟卡片一起做次像素平移,平移中也銳利
export function drawTitleLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  dpr: number,
  tm: TitleMetrics,
): void {
  const base = titleBaselineOffset(ctx, tm)
  ctx.font = tm.font
  ctx.fillStyle = pal().text
  ctx.textBaseline = 'alphabetic'
  const rx = Math.round(x * dpr) / dpr
  for (let i = 0; i < lines.length; i++) {
    const ry = Math.round((y + i * tm.lineH + base) * dpr) / dpr
    ctx.fillText(lines[i], rx, ry)
  }
}
