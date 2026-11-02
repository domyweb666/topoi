// 卡片內文一行的畫法:行首記號(bullet / 編號 / todo / 問題章 / 引用條)與一條 visual line 裡的 spans
// (粗體、code、螢光筆)。2026-11-02 從 cardCanvasRenderer.ts 拆出來(守 CLAUDE.md §2.1 的 400 行上限),
// 排版(斷行、行高、margin)留在那邊,這裡只管把已經排好的一行畫出來。都是設計座標,呼叫端已經 transform 好

import type { InlineSpan, ParsedLine } from './cardMarkdownParse'
import { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_BG } from '../card/markdown/highlightColors'
import {
  BULLET_CY,
  FONT_FAMILY,
  LIST_PREFIX_W,
  QUESTION_PREFIX_W,
  QUOTE_PREFIX_W,
  SUBQ_PREFIX_W,
  baselineIn,
  fontBox,
  measure,
  spanFont,
} from './cardCanvasStyles'
import { pal } from './canvasPalette'
import { drawQuestionMark } from './cardCanvasQa'

// 畫 bullet / numbered / todo / quote 的 prefix,回傳 prefix 寬度(設計 px,
// 要跟 prefixWidth() 一致)。呼叫端已把 ctx transform 成設計座標
export function drawLinePrefix(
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
export function drawSpans(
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
