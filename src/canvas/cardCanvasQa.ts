import type { ParsedLine } from './cardMarkdownParse'
import { FONT_FAMILY, PADDING_LEFT, PADDING_RIGHT, QUESTION_PAD_Y } from './cardCanvasStyles'
import { pal } from './canvasPalette'

// 問題集卡的第三格「問題模組」在遠景 canvas 的畫法(2026-11-02 多米:拉遠時問題集卡缺一塊)。
// 以前遠景把問題集卡當標題帶卡畫,問題行是一般子彈、一路接在開場後面;拉近換成 DOM 時,
// 問題突然跳到卡片下半部的模組裡。這裡照 DOM 的 .cardbox-qa 量到的數字(scripts 探針,同日)畫:
//   模組 = 第三格(高度跟原文格共用 sourcePaneH),上緣 1px 線,標頭 32(「問題」+ 進度條 + n / m),
//   清單左右內距 22,每列上下內距 11(cardCanvasStyles 的 QUESTION_*)
// 近景那層(cardCanvasNote)畫底色、線、標頭與字;找路層只畫灰線與圓章,不畫格子底色(同原文格)
export const QA_HEAD_H = 32
const QA_HEAD_PAD_TOP = 10
const QA_HEAD_FONT_PX = 11
const QA_BAR_W = 72
const QA_BAR_H = 4
const QA_BAR_TOP = 16 // 標頭頂往下
const QA_COUNT_W = 32
const QA_COUNT_GAP = 10
const MARK_PX = 24

// 模組從第一條頂層問題開始到卡尾(同 card/markdown/parser.ts 的 groupQuestionSet)
export function qaStartIndex(lines: ParsedLine[]): number {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind === 'question' && lines[i].indent === 0) return i
  }
  return -1
}

// 清單第一列的文字從哪裡開始(模組頂往下):上緣線 + 標頭 + 第一列上內距
export function qaListTop(paneTop: number): number {
  return paneTop + 1 + QA_HEAD_H + QUESTION_PAD_Y
}

// 模組的底色、上緣線、標頭。設計座標(呼叫端已 scale(zoom));tooSmall 時只畫底與線
export function drawQaFrame(
  ctx: CanvasRenderingContext2D,
  lines: ParsedLine[],
  from: number,
  top: number,
  h: number,
  designW: number,
  tooSmall: boolean,
): void {
  ctx.fillStyle = pal().qaBg
  ctx.fillRect(0, top, designW, h)
  ctx.fillStyle = pal().border
  ctx.fillRect(0, top, designW, 1)
  if (tooSmall || h < 1 + QA_HEAD_H) return
  let total = 0
  let done = 0
  for (let i = from; i < lines.length; i++) {
    if (lines[i].kind !== 'question' || lines[i].indent > 0) continue
    total++
    if (lines[i].checked) done++
  }
  const headTop = top + 1
  const textY = headTop + QA_HEAD_PAD_TOP
  ctx.textBaseline = 'top'
  ctx.font = `700 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  ctx.fillStyle = pal().accentDeep
  ctx.fillText('問題', PADDING_LEFT, textY)
  // 進度條:右邊數字欄 32 寬、跟條子隔 10
  const countRight = designW - PADDING_RIGHT
  const barX = countRight - QA_COUNT_W - QA_COUNT_GAP - QA_BAR_W
  const barY = headTop + QA_BAR_TOP
  ctx.fillStyle = pal().qaBar
  ctx.beginPath()
  ctx.roundRect(barX, barY, QA_BAR_W, QA_BAR_H, QA_BAR_H / 2)
  ctx.fill()
  if (total > 0 && done > 0) {
    ctx.fillStyle = pal().accent
    ctx.beginPath()
    ctx.roundRect(barX, barY, (QA_BAR_W * done) / total, QA_BAR_H, QA_BAR_H / 2)
    ctx.fill()
  }
  ctx.font = `600 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  ctx.fillStyle = pal().textMuted
  ctx.textAlign = 'right'
  ctx.fillText(`${done} / ${total}`, countRight, textY)
  ctx.textAlign = 'left'
}

// 問題前面的圓章(.cardbox-question-mark):頂層畫號碼、子問題畫問號;答過的實心藕荷、白字,
// 沒答的空心藕荷圈。x 是這一列的左緣、y 是行頂;文字從 x + QUESTION_PREFIX_W 起(prefixWidth)
export function drawQuestionMark(ctx: CanvasRenderingContext2D, line: ParsedLine, x: number, y: number, zoom: number): void {
  const cx = x + MARK_PX / 2
  const cy = y + 1 + MARK_PX / 2
  ctx.beginPath()
  ctx.arc(cx, cy, MARK_PX / 2 - 0.5, 0, Math.PI * 2)
  if (line.checked) {
    ctx.fillStyle = pal().accent
    ctx.fill()
  } else {
    ctx.strokeStyle = pal().accent
    ctx.lineWidth = Math.max(1, 1 / zoom)
    ctx.stroke()
  }
  ctx.font = `700 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  ctx.fillStyle = line.checked ? pal().onAccent : pal().accentDeep
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(line.indent > 0 ? '?' : String(line.numberedIndex ?? ''), cx, cy + 0.5)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
}
