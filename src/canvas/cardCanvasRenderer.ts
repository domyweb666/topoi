// Plan B:自寫 canvas markdown renderer(取代 html-to-image snap）
// 目標:medium tier 視覺盡量貼近 high tier (DOM CardView + MarkdownView)
// 對齊 .cardbox-card-body 的 CSS 字級、padding、bullet、quote、heading...
// 每 frame 重新繪製;md → ParsedLine[] 的解析半邊在 cardMarkdownParse.ts,
// 樣式常數與量測在 cardCanvasStyles.ts,筆記卡的三格版位在 cardCanvasNote.ts(入口 drawCard),
// 一行裡的行首記號與 spans 怎麼畫在 cardCanvasLinePaint.ts
//
// 2026-07-11 M1:量測與斷行全部改在「設計座標」做(fontPx 不乘 zoom),繪製時用
// ctx.translate + ctx.scale(zoom) 一次縮放到螢幕。canvas 文字寬度對 font-size 是
// 線性的,斷行點不隨 zoom 變 — 之前 measure 快取以 zoom 相依的 fontPx 當 key,
// 每個 zoom 刻度(0.01 一格)全面 cache miss,縮放手勢期間逐字 measureText 重跑
// 所有可見卡,一格一頓。

import type { Card } from '../store/cardStore'
import { CARD_HEADER_H } from './cardHeaderH'
import { getParsedLines, type InlineSpan, type ParsedLine } from './cardMarkdownParse'
import {
  COMPACT_EMPTY_H,
  INDENT_PX,
  PADDING_BOTTOM,
  PADDING_LEFT,
  PADDING_RIGHT,
  PADDING_TOP,
  QUESTION_PAD_RIGHT,
  STYLES,
  blockMargins,
  collapseMargins,
  measure,
  prefixWidth,
  spanFont,
} from './cardCanvasStyles'
import { drawAnswerChips, drawQaRowUnder } from './cardCanvasQa'
import { drawLinePrefix, drawSpans } from './cardCanvasLinePaint'

// 把 span 流按 max width 切成多個 visual line(每行各自一組 span)
// 用 measureText 做 char-by-char accumulate,wrap 點跟 DOM 接近(雖然 DOM 用 word-aware 演算法)
// export 是給單元測試用(斷行是純函式:同 spans + 同寬度 → 同結果,與 zoom 無關)
export function wrapSpans(
  ctx: CanvasRenderingContext2D,
  spans: InlineSpan[],
  maxWidthPx: number,
  baseWeight: number,
  fontPx: number,
): InlineSpan[][] {
  const visual: InlineSpan[][] = []
  let currentLine: InlineSpan[] = []
  let currentLineWidth = 0

  const flushLine = () => {
    if (currentLine.length > 0) visual.push(currentLine)
    currentLine = []
    currentLineWidth = 0
  }

  for (const span of spans) {
    const font = spanFont(span, baseWeight, fontPx)
    const fullWidth = measure(ctx, span.text, font)
    // 整段塞得下 → 直接 push
    if (currentLineWidth + fullWidth <= maxWidthPx) {
      currentLine.push(span)
      currentLineWidth += fullWidth
      continue
    }
    // 塞不下 → 逐字找 break point
    let buf = ''
    let bufWidth = 0
    for (const ch of span.text) {
      const chWidth = measure(ctx, ch, font)
      if (currentLineWidth + bufWidth + chWidth > maxWidthPx) {
        // 把目前 buf push 進當前行(若非空)然後換行
        if (buf) {
          currentLine.push({ ...span, text: buf })
        }
        flushLine()
        buf = ch
        bufWidth = chWidth
      } else {
        buf += ch
        bufWidth += chWidth
      }
    }
    if (buf) {
      currentLine.push({ ...span, text: buf })
      currentLineWidth += bufWidth
    }
  }
  if (currentLine.length > 0) visual.push(currentLine)
  return visual
}

// 斷行結果快取:設計座標量測後,同卡同寬度的 visual lines 與 zoom 無關,縮放期間
// 整份重用,每幀繪製剩純 fillText。
// - 以 Card 物件當 WeakMap key:編輯內容會產生新 Card 物件 → 自動失效
// - width 連著存:placement resize 改變可用寬度時要重新斷行
type CardWraps = { width: number; wraps: InlineSpan[][][] }
const wrapCache = new WeakMap<Card, CardWraps>()

// 對每個 parsed line 算斷行後的 visual lines(索引對齊 getParsedLines 的結果)
export function layoutCard(ctx: CanvasRenderingContext2D, card: Card, contentW: number): InlineSpan[][][] {
  const cached = wrapCache.get(card)
  if (cached && cached.width === contentW) return cached.wraps
  const lines = getParsedLines(card)
  const wraps: InlineSpan[][][] = lines.map((line) => {
    if (line.spans.length === 0) return []
    const style = STYLES[line.kind]
    const maxW =
      contentW - line.indent * INDENT_PX - prefixWidth(ctx, line, style.fontPx) -
      (line.kind === 'question' ? QUESTION_PAD_RIGHT : 0)
    return wrapSpans(ctx, line.spans, maxW, style.weight, style.fontPx)
  })
  wrapCache.set(card, { width: contentW, wraps })
  return wraps
}

export type DrawLinesOptions = {
  // 空段落壓成 COMPACT_EMPTY_H(原文格,對齊 .cardbox-source-body 的空段落規則)
  compactEmpty?: boolean
}

// export 給 cardCanvasGreek:灰線模型跟這裡用同一套行高,改一邊要改兩邊
export function lineHeightOf(line: ParsedLine, wrap: InlineSpan[][], compactEmpty: boolean): number {
  const style = STYLES[line.kind]
  if (line.kind === 'divider') return style.lineHeight
  if (line.spans.length === 0) return compactEmpty && line.kind === 'p' ? COMPACT_EMPTY_H : style.lineHeight
  return Math.max(1, wrap.length) * style.lineHeight
}

// lines[from, to) 的自然高度(設計 px,含上下 margin):筆記卡算筆記格要多高用
export function measureLines(
  lines: ParsedLine[],
  wraps: InlineSpan[][][],
  from: number,
  to: number,
  opts: DrawLinesOptions = {},
): number {
  const compactEmpty = opts.compactEmpty === true
  let h = 0
  let prevBottom: number | null = null
  for (let i = from; i < to; i++) {
    const line = lines[i]
    if (line.kind === 'sourceHead') continue
    const m = blockMargins(line, compactEmpty)
    // 第一塊的上距 DOM 歸零;之後每塊跟前一塊的 margin 合併
    if (prevBottom !== null) h += collapseMargins(prevBottom, m.top)
    h += lineHeightOf(line, wraps[i], compactEmpty)
    prevBottom = m.bottom
  }
  return h
}

// 畫 lines[from, to):從 startY 往下畫,超過 yLimit 就停。設計座標,呼叫端已經
// translate / scale 到這張卡。回傳畫完停在的 y
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: ParsedLine[],
  wraps: InlineSpan[][][],
  from: number,
  to: number,
  designW: number,
  startY: number,
  yLimit: number,
  zoom: number,
  opts: DrawLinesOptions = {},
): number {
  const compactEmpty = opts.compactEmpty === true
  let cy = startY
  let prevBottom: number | null = null
  for (let i = from; i < to; i++) {
    const line = lines[i]
    if (line.kind === 'sourceHead') continue
    const style = STYLES[line.kind]
    // 區塊之間的 margin(段距、h2 / h3 / quote 的上下距)跟 DOM 一樣合併後先佔掉;
    // 第一塊的上距歸零、最後一塊的下距不佔(measureLines 同一套規則)
    const m = blockMargins(line, compactEmpty)
    if (prevBottom !== null) cy += collapseMargins(prevBottom, m.top)
    prevBottom = m.bottom
    // 跳畫門檻仍以「螢幕字級」判斷:縮太遠字太小不畫,但仍佔行高位置(避免後面行錯位)
    if (style.fontPx * zoom < 4) {
      cy += lineHeightOf(line, wraps[i], compactEmpty)
      if (cy > yLimit) break
      continue
    }

    // 分隔線:沒有文字,直接畫一條虛線佔一行(對齊 DOM 的 .cardbox-divider)
    if (line.kind === 'divider') {
      const dy = Math.round(cy + style.lineHeight / 2) + 0.5
      ctx.save()
      ctx.strokeStyle = style.color
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(PADDING_LEFT, dy)
      ctx.lineTo(designW - PADDING_RIGHT, dy)
      ctx.stroke()
      ctx.restore()
      cy += style.lineHeight
      if (cy > yLimit) break
      continue
    }

    let textStartX = PADDING_LEFT + line.indent * INDENT_PX

    // 問題列的底(答過的淡底、子問題的左線)墊在章與字下面;答案卡小標籤在字底下一行
    if (line.kind === 'question' || line.kind === 'subQuestion') {
      drawQaRowUnder(ctx, line, wraps[i].length, PADDING_LEFT, cy, designW)
    }
    // prefix:bullet / numbered / todo / quote / 問題章
    textStartX += drawLinePrefix(ctx, line, textStartX, cy, style.fontPx, style.lineHeight, style.color, zoom)
    if (line.refs && line.refs.length > 0) {
      drawAnswerChips(ctx, line.refs, textStartX, cy + lineHeightOf(line, wraps[i], compactEmpty), designW - PADDING_RIGHT)
    }

    // 空 spans → 視為空行,只佔一行高度(不畫任何東西)
    if (line.spans.length === 0) {
      cy += lineHeightOf(line, wraps[i], compactEmpty)
      if (cy > yLimit) break
      continue
    }

    for (const vl of wraps[i]) {
      if (cy + style.lineHeight > yLimit) {
        cy = yLimit + 1 // 標記已滿
        break
      }
      drawSpans(ctx, vl, textStartX, cy, style.fontPx, style)
      cy += style.lineHeight
    }
    if (cy > yLimit) break
  }
  return cy
}

// 一般卡(沒有原文區):在 (sx, sy) 起始點、給定 sw × sh 的卡片區域內畫 markdown
// zoom = 螢幕縮放。量測 / 斷行全在設計座標(見檔頭註解),繪製用 ctx transform 縮放
// headerH = 這張卡 DOM 工具列佔的高度(cardHeaderH),內文從它下面才開始
export function drawCardContent(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  headerH: number = CARD_HEADER_H,
): void {
  if (!card.md) return
  // 設計座標尺寸。designW 四捨五入消掉 sw/zoom 的浮點雜訊(sw = p.width * zoom
  // 再除回來會差 1e-13 級),不然 wrapCache 的 width 比對在每個 zoom 刻度都 miss
  const designW = Math.round(sw / zoom)
  const designH = sh / zoom
  const contentW = designW - PADDING_LEFT - PADDING_RIGHT
  const usableH = designH - headerH - PADDING_TOP - PADDING_BOTTOM
  if (contentW * zoom < 20 || usableH < STYLES.p.lineHeight) return

  const lines = getParsedLines(card)
  const wraps = layoutCard(ctx, card, contentW)

  // 之後全部以設計座標畫,由 transform 縮放到螢幕。save/restore 順便隔離
  // font / fillStyle / strokeStyle / lineWidth,不外漏給 CanvasLayer 畫下一張卡的邊框
  ctx.save()
  ctx.translate(sx, sy)
  ctx.scale(zoom, zoom)
  // 頂部工具列預留(對齊 DOM,內文從這下面才開始)
  drawLines(ctx, lines, wraps, 0, lines.length, designW, headerH + PADDING_TOP, designH - PADDING_BOTTOM, zoom)
  ctx.restore()
}
