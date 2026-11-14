import type { ParsedLine } from './cardMarkdownParse'
import {
  FONT_FAMILY,
  PADDING_LEFT,
  PADDING_RIGHT,
  QUESTION_ANSWER_H,
  QUESTION_PAD_Y,
  STYLES,
  SUBQ_INDENT,
  SUBQ_PAD_Y,
  baselineIn,
  measure,
} from './cardCanvasStyles'
import { pal } from './canvasPalette'
import { useCardStore } from '../store/cardStore'
import { previewLabel } from '../card/previewLabel'

// 問題集卡的第三格「問題模組」在遠景 canvas 的畫法(2026-11-02 多米:拉遠時問題集卡缺一塊)。
// 以前遠景把問題集卡當標題帶卡畫,問題行是一般子彈、一路接在開場後面;拉近換成 DOM 時,
// 問題突然跳到卡片下半部的模組裡。這裡照 DOM 的 .cardbox-qa 量到的數字(scripts 探針,同日)畫:
//   模組 = 第三格(高度跟原文格共用 sourcePaneH),上緣 1px 線,標頭 32(「問題」+ 進度條 + n / m),
//   清單左右內距 24,每列上下內距 12(cardCanvasStyles 的 QUESTION_*;2026-11-14 收成設計代號)
// 近景那層(cardCanvasNote)畫底色、線、標頭與字;找路層只畫灰線與圓章,不畫格子底色(同原文格)
export const QA_HEAD_H = 32
const QA_HEAD_PAD_TOP = 10
const QA_HEAD_FONT_PX = 11
const QA_HEAD_LINE_H = 16
const QA_HEAD_LETTER_PX = 0.66 // 0.06em
const QA_HEAD_LETTER = `${QA_HEAD_LETTER_PX}px`
const QA_BAR_W = 72
const QA_BAR_H = 4
const QA_BAR_TOP = 16 // 標頭頂往下
const QA_COUNT_W = 32
const QA_COUNT_GAP = 10
const MARK_PX = 24
// 答過那一列的底:比文字列左右各多 8、圓角 8(.cardbox-question.is-answered 的 margin 0 -8px)
const ROW_BLEED = 8
const ROW_RADIUS = 8
const SUBQ_LINE_W = 2
// 答案卡小標籤(.cardbox-qa .cardbox-card-ref):上距 8、高 24(4 + 16 + 4)、左右內距 10、圓角 6、
// 13px 500 字;前面一個 9×7(含 1.3 框)的小卡片輪廓,跟字隔 6;兩顆之間隔 6
const CHIP_MARGIN_TOP = 8
const CHIP_H = 24
const CHIP_PAD_X = 10
const CHIP_PAD_Y = 4
const CHIP_LINE_H = 16
const CHIP_RADIUS = 6
const CHIP_FONT = `500 13px ${FONT_FAMILY}`
const CHIP_ICON_W = 11.6
const CHIP_ICON_H = 9.6
const CHIP_ICON_BORDER = 1.3
const CHIP_GAP = 6
const CHIP_GAP_BETWEEN = 6

// 模組從第一條頂層問題開始到卡尾(同 card/markdown/parser.ts 的 groupQuestionSet)
export function qaStartIndex(lines: ParsedLine[]): number {
  for (let i = 0; i < lines.length; i++) if (lines[i].kind === 'question') return i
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
    if (lines[i].kind !== 'question') continue
    total++
    if (lines[i].checked) done++
  }
  const headTop = top + 1
  // 標頭一行高 16、字距 0.06em;基線照 CSS 的半行距算
  const headFont = `700 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  const base = baselineIn(ctx, headFont, headTop + QA_HEAD_PAD_TOP, QA_HEAD_LINE_H)
  ctx.textBaseline = 'alphabetic'
  ctx.letterSpacing = QA_HEAD_LETTER
  ctx.font = headFont
  ctx.fillStyle = pal().accentDeep
  ctx.fillText('問題', PADDING_LEFT, base)
  // 進度條:右邊數字欄 32 寬、跟條子隔 10
  const countRight = designW - PADDING_RIGHT
  const barX = countRight - QA_COUNT_W - QA_COUNT_GAP - QA_BAR_W
  const barY = headTop + QA_BAR_TOP
  ctx.fillStyle = pal().qaBar
  ctx.beginPath()
  ctx.roundRect(barX, barY, QA_BAR_W, QA_BAR_H, QA_BAR_H / 2)
  ctx.fill()
  if (total > 0 && done > 0) {
    // 跟答過的圓章同色(--cb-accent):深色下比 accent 暗一階
    ctx.fillStyle = pal().qaMarkFill
    ctx.beginPath()
    ctx.roundRect(barX, barY, (QA_BAR_W * done) / total, QA_BAR_H, QA_BAR_H / 2)
    ctx.fill()
  }
  ctx.font = `600 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  ctx.fillStyle = pal().textMuted
  ctx.textAlign = 'right'
  // 右對齊時字距會加在最後一個字後面,往右補回來,右緣才跟 DOM 切齊
  ctx.fillText(`${done} / ${total}`, countRight + QA_HEAD_LETTER_PX, base)
  ctx.textAlign = 'left'
  ctx.letterSpacing = '0px'
  ctx.textBaseline = 'top'
}

// 問題前面的圓章(.cardbox-question-mark):答過的實心藕荷、白字;沒答的淡框、灰藕色號碼。
// 子問題沒有章(2026-11-02 多米:只留細左線)。x 是這一列的左緣、y 是行頂;
// 文字從 x + QUESTION_PREFIX_W 起(prefixWidth)
export function drawQuestionMark(ctx: CanvasRenderingContext2D, line: ParsedLine, x: number, y: number, zoom: number): void {
  const cx = x + MARK_PX / 2
  const cy = y + 1 + MARK_PX / 2
  ctx.beginPath()
  ctx.arc(cx, cy, MARK_PX / 2 - 0.5, 0, Math.PI * 2)
  if (line.checked) {
    ctx.fillStyle = pal().qaMarkFill
    ctx.fill()
  } else {
    ctx.strokeStyle = pal().qaMarkLine
    ctx.lineWidth = Math.max(1, 1 / zoom)
    ctx.stroke()
  }
  ctx.font = `700 ${QA_HEAD_FONT_PX}px ${FONT_FAMILY}`
  ctx.fillStyle = line.checked ? pal().onAccent : pal().qaMarkText
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(line.numberedIndex ?? ''), cx, cy + 0.5)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
}

// 一列問題的底下那層:答過的列鋪淡底(比文字左右各寬 8、圓角 8,蓋住整列含小標籤那一行);
// 子問題畫左邊那條 2px 細線(整列高,含上下內距)。x 是這一列的左緣(縮排前)、y 是第一行行頂
export function drawQaRowUnder(
  ctx: CanvasRenderingContext2D,
  line: ParsedLine,
  rows: number,
  x: number,
  y: number,
  designW: number,
): void {
  if (line.kind === 'question' && line.checked) {
    const h = QUESTION_PAD_Y * 2 + Math.max(1, rows) * STYLES.question.lineHeight + QUESTION_ANSWER_H
    ctx.fillStyle = pal().qaRowBg
    ctx.beginPath()
    ctx.roundRect(x - ROW_BLEED, y - QUESTION_PAD_Y, designW - PADDING_LEFT - PADDING_RIGHT + ROW_BLEED * 2, h, ROW_RADIUS)
    ctx.fill()
  } else if (line.kind === 'subQuestion') {
    const lx = x + line.indent * SUBQ_INDENT
    ctx.fillStyle = pal().qaBar
    ctx.fillRect(lx, y - SUBQ_PAD_Y, SUBQ_LINE_W, Math.max(1, rows) * STYLES.subQuestion.lineHeight + SUBQ_PAD_Y * 2)
  }
}

// 答案卡的小標籤(.cardbox-card-ref,問題模組裡):問題文字底下一行,左緣跟文字切齊。
// 字是答案卡的第一行(同 CardRefChip 的 previewLabel),每次畫都從 store 讀,答案卡改標題就跟著換。
// 找不到卡:紅底「未知卡片」。y 是問題最後一行的行底
export function drawAnswerChips(
  ctx: CanvasRenderingContext2D,
  refs: readonly string[],
  x: number,
  y: number,
  maxRight: number,
): void {
  let cx = x
  const top = y + CHIP_MARGIN_TOP
  // 字的行框在上下內距 4 之間、高 16
  const base = baselineIn(ctx, CHIP_FONT, top + CHIP_PAD_Y, CHIP_LINE_H)
  ctx.textBaseline = 'alphabetic'
  for (const chip of answerChips(ctx, refs)) {
    if (cx + chip.w > maxRight && cx > x) break // 一行放不下的不畫(DOM 會折到下一行,很少見)
    ctx.fillStyle = chip.missing ? pal().dangerBg : pal().qaRefBg
    ctx.beginPath()
    ctx.roundRect(cx, top, chip.w, CHIP_H, CHIP_RADIUS)
    ctx.fill()
    const color = chip.missing ? pal().danger : pal().accentDeep
    // 前面一張小卡片的輪廓:這是一張卡,不是一個標籤
    ctx.save()
    ctx.globalAlpha *= 0.75
    ctx.strokeStyle = color
    ctx.lineWidth = CHIP_ICON_BORDER
    ctx.beginPath()
    ctx.roundRect(cx + CHIP_PAD_X + CHIP_ICON_BORDER / 2, top + (CHIP_H - CHIP_ICON_H) / 2 + CHIP_ICON_BORDER / 2, CHIP_ICON_W - CHIP_ICON_BORDER, CHIP_ICON_H - CHIP_ICON_BORDER, 2)
    ctx.stroke()
    ctx.restore()
    ctx.font = CHIP_FONT
    ctx.fillStyle = color
    const tx = cx + CHIP_PAD_X + CHIP_ICON_W + CHIP_GAP
    ctx.fillText(chip.label, tx, base)
    if (chip.missing) ctx.fillRect(tx, top + CHIP_H / 2, chip.textW, 1)
    cx += chip.w + CHIP_GAP_BETWEEN
  }
  ctx.textBaseline = 'top'
}

// 小標籤的字與寬:畫的時候用,灰線模型也用(拉遠時畫成一塊)
export function answerChips(
  ctx: CanvasRenderingContext2D,
  refs: readonly string[],
): { label: string; textW: number; w: number; missing: boolean }[] {
  const cards = useCardStore.getState().cards
  return refs.map((id) => {
    const md = cards.get(id)?.md
    const label = previewLabel(md)
    const textW = measure(ctx, label, CHIP_FONT)
    return { label, textW, w: CHIP_PAD_X * 2 + CHIP_ICON_W + CHIP_GAP + textW, missing: !md }
  })
}
