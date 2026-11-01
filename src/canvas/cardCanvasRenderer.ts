// Plan B:自寫 canvas markdown renderer(取代 html-to-image snap）
// 目標:medium tier 視覺盡量貼近 high tier (DOM CardView + MarkdownView)
// 對齊 .cardbox-card-body 的 CSS 字級、padding、bullet、quote、heading...
// 每 frame 重新繪製;md → ParsedLine[] 的解析半邊在 cardMarkdownParse.ts,
// 樣式常數與量測在 cardCanvasStyles.ts,筆記卡的三格版位在 cardCanvasNote.ts(入口 drawCard)
//
// 2026-07-11 M1:量測與斷行全部改在「設計座標」做(fontPx 不乘 zoom),繪製時用
// ctx.translate + ctx.scale(zoom) 一次縮放到螢幕。canvas 文字寬度對 font-size 是
// 線性的,斷行點不隨 zoom 變 — 之前 measure 快取以 zoom 相依的 fontPx 當 key,
// 每個 zoom 刻度(0.01 一格)全面 cache miss,縮放手勢期間逐字 measureText 重跑
// 所有可見卡,一格一頓。

import type { Card } from '../store/cardStore'
import { CARD_HEADER_H } from './cardHeaderH'
import { getParsedLines, type InlineSpan, type ParsedLine } from './cardMarkdownParse'
import { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_BG } from '../card/markdown/highlightColors'
import {
  BULLET_CY,
  COMPACT_EMPTY_H,
  FONT_FAMILY,
  INDENT_PX,
  LIST_PREFIX_W,
  PADDING_BOTTOM,
  PADDING_LEFT,
  PADDING_RIGHT,
  PADDING_TOP,
  QUESTION_PAD_RIGHT,
  QUESTION_PREFIX_W,
  QUOTE_PREFIX_W,
  SUBQ_PREFIX_W,
  STYLES,
  blockMargins,
  collapseMargins,
  measure,
  prefixWidth,
  spanFont,
  baselineIn,
  fontBox,
} from './cardCanvasStyles'
import { pal } from './canvasPalette'
import { drawAnswerChips, drawQaRowUnder, drawQuestionMark } from './cardCanvasQa'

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

// 畫 bullet / numbered / todo / quote 的 prefix,回傳 prefix 寬度(設計 px,
// 要跟 prefixWidth() 一致)。呼叫端已把 ctx transform 成設計座標
function drawLinePrefix(
  ctx: CanvasRenderingContext2D,
  line: ParsedLine,
  x: number,
  y: number,
  fontPx: number,
  lineHeight: number,
  textColor: string,
  zoom: number,
): number {
  switch (line.kind) {
    case 'list': {
      // 對齊 .cardbox-edit-li::before(theme-apple.css):8×8 藕荷圓點,left 5 / top 11,
      // 也就是圓心在 (9, BULLET_CY);第一層實心、子層 2px 空心環(多米 2026-09-11)
      ctx.beginPath()
      if (line.indent > 0) {
        ctx.strokeStyle = pal().accent
        ctx.lineWidth = 2
        ctx.arc(x + 9, y + BULLET_CY, 3, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        ctx.fillStyle = pal().accent
        ctx.arc(x + 9, y + BULLET_CY, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = textColor
      return LIST_PREFIX_W
    }
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      const font = `400 ${fontPx}px ${FONT_FAMILY}`
      const base = baselineIn(ctx, font, y, lineHeight)
      ctx.font = font
      ctx.fillStyle = textColor
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(marker, x, base)
      ctx.textBaseline = 'top'
      return Math.max(LIST_PREFIX_W, measure(ctx, marker, font) + 4)
    }
    case 'todo': {
      const boxSize = fontPx * 0.85
      const boxY = y + (lineHeight - boxSize) / 2
      ctx.strokeStyle = pal().todoBox
      // 線寬會被 scale(zoom) 放大縮小,除回去維持螢幕 1px(跟改設計座標前一致)
      ctx.lineWidth = 1 / zoom
      ctx.strokeRect(x + 2, boxY, boxSize, boxSize)
      if (line.checked) {
        ctx.fillStyle = pal().textBody
        ctx.font = `${fontPx * 0.9}px ${FONT_FAMILY}`
        ctx.textBaseline = 'top'
        ctx.fillText('✓', x + 3, boxY - 2)
      }
      ctx.fillStyle = textColor
      return LIST_PREFIX_W
    }
    case 'question':
      drawQuestionMark(ctx, line, x, y, zoom)
      ctx.fillStyle = textColor
      return QUESTION_PREFIX_W
    case 'subQuestion':
      return SUBQ_PREFIX_W
    case 'quote': {
      // 對齊 .cardbox-card-body blockquote:左側 2px 灰條(#c8c8d0),上下 padding 2px 已算進
      // topMargin / bottomMargin,條子就畫滿整行外加那 2px
      ctx.fillStyle = pal().hrLine
      ctx.fillRect(x, y - 2, 2, lineHeight + 4)
      ctx.fillStyle = textColor
      return QUOTE_PREFIX_W
    }
    default:
      return 0
  }
}

// 畫一條 visual line 內的所有 spans(可能含 bold/italic/code/highlight),設計座標
function drawSpans(
  ctx: CanvasRenderingContext2D,
  spans: InlineSpan[],
  startX: number,
  y: number,
  fontPx: number,
  style: { weight: number; color: string; lineHeight: number },
): void {
  let x = startX
  // 整行共用一條基線(CSS 的 strut 用這一行的字型決定);粗體、code 的字對齊同一條線
  const base = baselineIn(ctx, `${style.weight} ${fontPx}px ${FONT_FAMILY}`, y, style.lineHeight)
  ctx.textBaseline = 'alphabetic'
  for (const span of spans) {
    const font = spanFont(span, style.weight, fontPx)
    const w = measure(ctx, span.text, font)

    // background(highlight / code):蓋住這段字的內容區(DOM inline 背景的範圍)
    if (span.highlight || span.code) {
      const box = fontBox(ctx, font)
      if (span.highlight) {
        // 跟近景 DOM 同一張色表、同一個預設(綠):之前寫死黃色,中景黃、拉近變綠(多米 2026-11-01)
        ctx.fillStyle = HIGHLIGHT_BG[span.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR]
        ctx.fillRect(x, base - box.ascent, w, box.ascent + box.descent)
      } else {
        ctx.fillStyle = pal().codeBg
        ctx.fillRect(x - 2, base - box.ascent, w + 4, box.ascent + box.descent)
      }
    }

    ctx.font = font
    ctx.fillStyle = style.color
    ctx.fillText(span.text, x, base)
    x += w
  }
  ctx.textBaseline = 'top'
}
