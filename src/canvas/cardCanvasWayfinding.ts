// 找路層:zoom 跌破 DOM 門檻(foveaIds 的遲滯 0.72 / 0.78)之後,canvas 畫一張卡的方式
// (2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期)。
//
// 多米找卡靠標題跟位置。以前中景整張卡等比縮小,標題 16 × 0.3 ≈ 5px 讀不到;這裡改成地圖的做法:
// 框、底色、三格色帶照 zoom 等比縮(位置與形狀是空間記憶的錨),標題用固定 12px 螢幕字級畫、
// 擠不下就「…」,內文換成灰線(cardCanvasGreek)。12 = 16 × 0.75:第 2 期門檻上移到 0.75 之後,
// DOM 標題在交界處剛好也是 12px,兩層切換不跳字級。
//
// 每個部件各自有「螢幕上夠大才畫」的門檻,所以沒有 0.2 那條硬邊界:卡片越小部件越少,
// 最後只剩 CanvasLayer 畫的色塊。
import type { Card } from '../store/cardStore'
import { cardLayout } from '../card/cardLayout'
import { firstLineTitle } from '../card/firstLineTitle'
import { getParsedLines, type InlineSpan, type ParsedLine } from './cardMarkdownParse'
import { layoutCard } from './cardCanvasRenderer'
import { FONT_FAMILY, PADDING_LEFT, PADDING_RIGHT, PADDING_TOP, STYLES } from './cardCanvasStyles'
import {
  NOTES_PAD_BOTTOM,
  NOTES_PAD_TOP,
  SRC_BODY_PAD_TOP,
  SRC_HEAD_H,
  TITLE_BORDER,
  TITLE_PAD_BOTTOM,
  TITLE_PAD_TOP,
  sourceHeadIndex,
} from './cardCanvasNote'
import { drawGreek, greekModelFor } from './cardCanvasGreek'
import { qaListTop, qaStartIndex } from './cardCanvasQa'
import {
  BADGE_H,
  BADGE_MIN_H,
  BADGE_MIN_W,
  backlinkBadgeFor,
  badgeWidth,
  drawBadge,
  topBadgeFor,
} from './cardCanvasBadges'
import { pal } from './canvasPalette'

export const TITLE_PX = 12
// 行高與字重照 DOM 的 h1(行高比例、700):交界處兩邊的行框一樣高,兩行標題的行距也接得上。
// TITLE_PX 改 13 時行高自動跟著變。TITLE_LINE_H / TITLE_FONT 是 12px 那組(地標標籤用)
export const TITLE_LINE_H = TITLE_PX * (STYLES.h1.lineHeight / STYLES.h1.fontPx)
export const TITLE_FONT = `${STYLES.h1.weight} ${TITLE_PX}px ${FONT_FAMILY}`

// 卡片自己的標題字級跟著 zoom 走,縮到 TITLE_PX 為止(2026-11-02):DOM 的 h1 改成 33px 後,
// 交界處 zoom 0.75 的 DOM 標題約 25px,canvas 還畫固定 12px 的話一跨過門檻標題就縮一半。
// 取整數 px:交界附近最多十幾種字級,量字 / 斷行 / 基線的快取照字級分開存,不會每個 zoom 刻度都重量
type TitleMetrics = { px: number; lineH: number; font: string }
const titleMetricsCache = new Map<number, TitleMetrics>()
function titleMetrics(px: number): TitleMetrics {
  let m = titleMetricsCache.get(px)
  if (!m) {
    m = { px, lineH: px * (STYLES.h1.lineHeight / STYLES.h1.fontPx), font: `${STYLES.h1.weight} ${px}px ${FONT_FAMILY}` }
    titleMetricsCache.set(px, m)
  }
  return m
}
function titleMetricsAt(zoom: number): TitleMetrics {
  return titleMetrics(Math.max(TITLE_PX, Math.round(STYLES.h1.fontPx * zoom)))
}
const TITLE_MAX_LINES = 2
const ELLIPSIS = '…'
// 卡片窄於這個螢幕寬就不畫標題(480 寬的卡約是 zoom 0.13)
export const TITLE_MIN_CARD_W = 64
// 一行內文在螢幕上矮於這個就連灰線也不畫(14px 字約 zoom 0.17)。量過 3:zoom 0.15 四百張全畫,
// 平移每幀從 2.2 變 4.6ms,換來的只是肉眼勉強看得出的紋理;4 以下只留色帶與原文格
export const GREEK_MIN_LINE_PX = 4
// 比這更小的卡只剩色塊:連色帶 / 原文格底色都省,鳥瞰五千張時每張只剩兩個 fillRect
const PANES_MIN_W = 40
const PANES_MIN_H = 24

const EMPTY_WRAPS: InlineSpan[][][] = []

// 對照開關:URL 帶 ?lodold=1 整層退回舊的等比縮小畫法。給 scripts/feel-probes/lod-perf.mjs 前後對量,
// 也給多米並排比較;桌面版沒有 query string,永遠是新畫法
export const WAYFINDING_OFF =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('lodold')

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
    lines.push(chars.slice(start, end).join('') + ELLIPSIS)
    return lines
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

// 原文標題列在第幾行:每幀每張卡都要問,掃一次就記住(Card 物件換掉自動失效)
const srcIdxCache = new WeakMap<Card, number>()
function sourceHeadIndexOf(card: Card, lines: ParsedLine[]): number {
  const hit = srcIdxCache.get(card)
  if (hit !== undefined) return hit
  const idx = sourceHeadIndex(lines)
  srcIdxCache.set(card, idx)
  return idx
}

// 斷行結果快取:同卡、同可用寬(取整)、同行數上限 → 同一份。平移時全部命中;縮放時每張卡
// 一幀重算一次,十幾個字的查表,便宜
type TitleLayout = { maxW: number; maxLines: number; px: number; lines: string[] }
const titleLayoutCache = new WeakMap<Card, TitleLayout>()

function titleLinesFor(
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
  ctx.font = tm.font
  const m = ctx.measureText('字')
  // 沒有 fontBoundingBox 的環境(測試的假 canvas)退回常見的 ascent 0.9em / descent 0.25em
  const ascent = Number.isFinite(m.fontBoundingBoxAscent) ? m.fontBoundingBoxAscent : tm.px * 0.9
  const descent = Number.isFinite(m.fontBoundingBoxDescent) ? m.fontBoundingBoxDescent : tm.px * 0.25
  const base = (tm.lineH - ascent - descent) / 2 + ascent
  titleBaselines.set(tm.px, base)
  return base
}

// 標題畫在螢幕座標,y 是第一行行框的頂;基線取整到裝置像素:canvas 的字不跟卡片一起做次像素平移,平移中也銳利
function drawTitleLines(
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

function clipRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
}

// 找路層畫一張卡。呼叫端(CanvasLayer)已經畫好底色與外框;ctx 是螢幕座標(只乘 dpr)。
// (sx, sy, sw, sh) 是卡片的螢幕矩形;headerH 是這張卡 DOM 工具列的設計高度(cardHeaderH);
// sourcePaneH 是原文格高度(metadata 或全域預設);collapsed 的卡只畫一行標題
export function drawCardWayfinding(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  headerH: number,
  sourcePaneH: number,
  dpr: number,
  collapsed: boolean,
): void {
  if (!card.md) return
  const tm = titleMetricsAt(zoom)
  if (collapsed) {
    // 摺疊的卡 DOM 標題在工具列那一條、字級固定,不跟著 h1 放大,維持 12px
    const ctm = titleMetrics(TITLE_PX)
    if (sw < TITLE_MIN_CARD_W || sh < TITLE_PX) return
    const { text } = wayfindingTitle(card)
    const padL = Math.max(6, PADDING_LEFT * zoom)
    const lines = titleLinesFor(ctx, card, text, sw - padL * 2, 1, ctm.px)
    if (lines.length === 0) return
    // 置中:DOM 的摺疊標題在工具列中段、text-align: center,交界處才不會從中間跳到左邊
    let w = 0
    for (const ch of lines[0]) w += titleMeasure(ctx, ch, ctm.px)
    drawTitleLines(ctx, lines, sx + (sw - w) / 2, sy + (sh - ctm.lineH) / 2, dpr, ctm)
    return
  }
  if (sw < PANES_MIN_W || sh < PANES_MIN_H) return

  const layout = cardLayout(card)
  const banded = layout !== 'flat'
  const lines = getParsedLines(card)
  const hasH1 = lines[0]?.kind === 'h1'
  // 拉遠後每張卡就是一整塊底色:標題色帶、原文格紙色、原文標題列都不畫(2026-11-01 多米)。
  // 疊在卡片底色(草稿灰、上色淡染)上會變成好幾種深淺,鳥瞰時一張卡看起來像好幾張;
  // 灰線、標題、角標照畫。格子的位置照算,灰線才落在跟 DOM 一樣的地方

  // 標題(螢幕 px)的行框跟著幾何版位走:交界處 zoom 0.75 跟 DOM 的 h1 落在同一格(lod-seam.mjs 量),
  // 拉遠時跟著卡片等比往左上角收;下限讓縮再遠標題也不貼邊
  const padL = Math.max(6, PADDING_LEFT * zoom)
  const padT = Math.max(4, (banded ? headerH + TITLE_PAD_TOP : headerH + PADDING_TOP) * zoom)
  // 角標(第 2 期):右上「問題集 N/M」或「草稿」、右下「↩ n」,卡片夠大才放;標題讓開右上角那顆
  const withBadges = sw >= BADGE_MIN_W && sh >= BADGE_MIN_H
  const topBadge = withBadges ? topBadgeFor(card) : null
  const topBadgeW = topBadge ? badgeWidth(ctx, topBadge) : 0
  const bottomBadge = withBadges ? backlinkBadgeFor(card) : null
  const drawBottomBadge = () => {
    if (bottomBadge) drawBadge(ctx, bottomBadge, sx + sw - 8, sy + sh - 6 - BADGE_H, dpr)
  }

  const { text: title, index: titleIdx } = wayfindingTitle(card)
  let titleLines: string[] = []
  if (title.length > 0 && sw >= TITLE_MIN_CARD_W && sh >= padT + tm.lineH + 4) {
    const maxLines = sh >= padT + 2 * tm.lineH + 6 ? TITLE_MAX_LINES : 1
    const titleMaxW = sw - padL * 2 - (topBadge ? topBadgeW + 8 : 0)
    titleLines = titleLinesFor(ctx, card, title, titleMaxW, maxLines, tm.px)
  }
  const titleBlockPx = titleLines.length > 0 ? padT + titleLines.length * tm.lineH + 4 : 0

  const designW = Math.round(sw / zoom)
  const designH = sh / zoom
  const contentW = designW - PADDING_LEFT - PADDING_RIGHT
  const showBody = STYLES.p.lineHeight * zoom >= GREEK_MIN_LINE_PX && contentW * zoom >= 20
  // 不畫內文就不斷行:layoutCard 第一次要逐字量整張卡,鳥瞰五十張長卡會是幾十萬次 measureText 的一次頓點。
  // 色帶高度那時用「標題一行」近似,兩行標題的卡差 25.6 × zoom,在這個倍率不到 5px
  const wraps = showBody ? layoutCard(ctx, card, contentW) : EMPTY_WRAPS

  // 標題格高:幾何帶高(DOM 的工具列 + 標題格)跟固定字級標題需要的高度取大,內文從它底下開始
  let bandDesignH = 0
  if (banded) {
    const rows = hasH1 ? (showBody ? Math.max(1, wraps[0]?.length ?? 1) : 1) : 0
    const titleH = TITLE_PAD_TOP + rows * STYLES.h1.lineHeight + TITLE_PAD_BOTTOM + TITLE_BORDER
    bandDesignH = Math.max(headerH + titleH, titleBlockPx / zoom)
  }
  if (titleLines.length > 0) drawTitleLines(ctx, titleLines, sx + padL, sy + padT, dpr, tm)
  if (topBadge) drawBadge(ctx, topBadge, sx + sw - 8, sy + 6, dpr)

  // 內文從哪一行、哪個高度(設計 px)開始
  const notesFrom = titleLines.length > 0 ? titleIdx + 1 : banded && hasH1 ? 1 : 0
  const notesTop = banded ? bandDesignH : Math.max(headerH + PADDING_TOP, titleBlockPx / zoom)
  const bodyH = designH - headerH
  const srcIdx = sourceHeadIndexOf(card, lines)

  if (!showBody) {
    // 字太小連灰線都省,只剩底色、標題、角標
    drawBottomBadge()
    return
  }

  ctx.save()
  ctx.translate(sx, sy)
  ctx.scale(zoom, zoom)
  // clip 只在內容真的比格子長才開:多數卡高度是貼著內容算的,省一個 clip 就省一次 clip stack 的進出
  const qaIdx = srcIdx < 0 && layout === 'qa' ? qaStartIndex(lines) : -1
  if (qaIdx >= 0) {
    // 問題集卡:開場在第二格、問題在第三格(跟 cardCanvasNote 同一套分格;格子底色與標頭不畫,同原文格)
    const titleH = bandDesignH - headerH
    const paneH = Math.max(0, Math.min(bodyH - titleH - TITLE_BORDER, sourcePaneH))
    const openH = Math.max(0, bodyH - titleH - paneH)
    const open = greekModelFor(ctx, card, lines, wraps, notesFrom, qaIdx, designW)
    if (openH > NOTES_PAD_TOP) {
      ctx.save()
      if (NOTES_PAD_TOP + open.height > openH) clipRect(ctx, 0, notesTop, designW, openH)
      drawGreek(ctx, open, notesTop + NOTES_PAD_TOP)
      ctx.restore()
    }
    const paneTop = notesTop + openH
    const qa = greekModelFor(ctx, card, lines, wraps, qaIdx, lines.length, designW)
    if (qaListTop(paneTop) + qa.height > paneTop + paneH) clipRect(ctx, 0, paneTop, designW, paneH)
    drawGreek(ctx, qa, qaListTop(paneTop))
  } else if (srcIdx < 0) {
    // 一般卡 / 標題帶卡:內文一路到卡底
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, lines.length, designW)
    const top = banded ? notesTop + NOTES_PAD_TOP : notesTop
    if (top + model.height > designH) clipRect(ctx, 0, notesTop, designW, designH - notesTop)
    drawGreek(ctx, model, top)
  } else if (lines[srcIdx].collapsed) {
    // 原文收合:筆記格吃到底(「原文」那條小面板拉遠不畫)
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, srcIdx, designW)
    if (notesTop + NOTES_PAD_TOP + model.height > designH) clipRect(ctx, 0, notesTop, designW, designH - notesTop)
    drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
  } else {
    // 三格:跟 cardCanvasNote.drawCard 同一套分格公式,只是內文換成灰線模型的自然高度
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, srcIdx, designW)
    const notesNatural = NOTES_PAD_TOP + model.height + NOTES_PAD_BOTTOM
    const titleH = bandDesignH - headerH
    // 第三格照自己的高、第二格吃剩下的(跟 DOM 的 --split-notes-box 同一條,2026-11-01 兩格分開)
    const srcH = Math.max(0, Math.min(bodyH - titleH - TITLE_BORDER, sourcePaneH))
    const notesH = Math.max(0, bodyH - titleH - srcH)
    if (notesH > NOTES_PAD_TOP) {
      if (notesNatural > notesH) {
        ctx.save()
        clipRect(ctx, 0, notesTop, designW, notesH)
        drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
        ctx.restore()
      } else {
        drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
      }
    }
    const srcTop = notesTop + notesH
    const bodyTop = srcTop + SRC_HEAD_H
    if (srcH - SRC_HEAD_H > SRC_BODY_PAD_TOP) {
      const srcModel = greekModelFor(ctx, card, lines, wraps, srcIdx + 1, lines.length, designW, {
        compactEmpty: true,
      })
      if (SRC_BODY_PAD_TOP + srcModel.height > srcH - SRC_HEAD_H) clipRect(ctx, 0, bodyTop, designW, srcH - SRC_HEAD_H)
      drawGreek(ctx, srcModel, bodyTop + SRC_BODY_PAD_TOP)
    }
  }
  ctx.restore()
  drawBottomBadge()
}
