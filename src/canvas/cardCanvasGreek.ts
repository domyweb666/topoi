// 找路層的內文「灰線」(2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期)。
//
// 中景(zoom 0.42 以下)以前把整張 markdown 等比縮小逐行 fillText:字只剩 3–7 px,人讀不到,
// 卻在每個 zoom 刻度重新光柵所有中文字形。這裡改成每個視覺行畫一條灰色矩形(Figma 縮遠時的
// 做法):保留「這張卡多長、哪裡有標題、哪裡有螢光筆」的質感,字形快取一次都不用碰。
//
// 模型在設計座標(不乘 zoom)建一次、以 Card 為 key 快取,之後每幀只是 translate / scale
// 後 fill 幾個 Path2D。矩形的排版規則(行高、段距、margin 合併、縮排、前綴寬)跟
// cardCanvasRenderer.drawLines 同一套,改那邊要一起改這邊。
import type { Card } from '../store/cardStore'
import type { InlineSpan, ParsedLine } from './cardMarkdownParse'
import { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_BG } from '../card/markdown/highlightColors'
import {
  INDENT_PX,
  PADDING_LEFT,
  PADDING_RIGHT,
  STYLES,
  SUBQ_INDENT,
  SUBQ_PAD_Y,
  blockMargins,
  collapseMargins,
  measure,
  measureCached,
  prefixWidth,
  spanFont,
} from './cardCanvasStyles'
import { lineHeightOf } from './cardCanvasRenderer'
import { pal } from './canvasPalette'
import { answerChips } from './cardCanvasQa'

export type GreekRect = { x: number; y: number; w: number; h: number }

export type GreekModel = {
  // 內文行(淺灰)
  bars: GreekRect[]
  // 標題行(深一點、厚一點)
  heads: GreekRect[]
  // 清單圓點、引言條、分隔線這類小記號(跟 bars 同色)
  marks: GreekRect[]
  // 螢光筆:色碼 → 色帶(畫在灰線底下)
  highlights: Map<string, GreekRect[]>
  // 自然高度(設計 px,含 margin 合併),跟 cardCanvasRenderer.measureLines 同一套規則
  height: number
}

export type GreekOptions = {
  // 原文格的空段落壓成 COMPACT_EMPTY_H(對齊 drawLines 的 compactEmpty)
  compactEmpty?: boolean
}

// 灰線顏色:內文淺灰、標題深灰。都是半透明,疊在卡片底色 / 草稿紙色上都成立

// 一條灰線佔字高的多少:0.5 ≈ 中文字的視覺重心,縮到 2px 時看起來還像一行字
const BAR_RATIO = 0.5
const HEAD_RATIO = 0.58

function pushHighlight(model: GreekModel, color: string, r: GreekRect): void {
  let arr = model.highlights.get(color)
  if (!arr) {
    arr = []
    model.highlights.set(color, arr)
  }
  arr.push(r)
}

// 一個視覺行的灰線:每個 span 一段(螢光筆要知道 span 的 x / 寬),span 之間連續
function pushVisualLine(
  ctx: CanvasRenderingContext2D,
  model: GreekModel,
  spans: InlineSpan[],
  startX: number,
  y: number,
  fontPx: number,
  lineHeight: number,
  weight: number,
  isHead: boolean,
): void {
  const barH = fontPx * (isHead ? HEAD_RATIO : BAR_RATIO)
  const barY = y + (lineHeight - barH) / 2
  let x = startX
  for (const span of spans) {
    const font = spanFont(span, weight, fontPx)
    // 整段 wrapSpans 量過就直接拿;被折行切出來的子段沒量過整串,但每個字都量過,加總就好
    // (灰線不在乎字距微差),第一次進視口的卡才不會為了灰線多開幾百次 measureText
    let w = measureCached(span.text, font)
    if (w === undefined) {
      w = 0
      for (const ch of span.text) w += measure(ctx, ch, font)
    }
    if (span.highlight) {
      // 跟 drawSpans 同一塊:y+2 起、字高 + 4
      pushHighlight(model, HIGHLIGHT_BG[span.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR], {
        x,
        y: y + 2,
        w,
        h: fontPx + 4,
      })
    }
    ;(isHead ? model.heads : model.bars).push({ x, y: barY, w, h: barH })
    x += w
  }
}

// 前綴記號:對齊 cardCanvasLinePaint.drawLinePrefix 的位置,只是全部簡化成小矩形
function pushPrefixMark(model: GreekModel, line: ParsedLine, x: number, y: number, lineHeight: number): void {
  switch (line.kind) {
    case 'list':
      // 圓點中心 (9, 11)、半徑 4 → 8×8 的方塊,縮小後就是一個點
      model.marks.push({ x: x + 5, y: y + 7, w: 8, h: 8 })
      return
    case 'todo':
      model.marks.push({ x: x + 2, y: y + (lineHeight - 10) / 2, w: 10, h: 10 })
      return
    case 'question':
      // 圓章 24×24、頂在行頂往下 1(cardCanvasQa.drawQuestionMark)
      model.marks.push({ x, y: y + 1, w: 24, h: 24 })
      return
    case 'subQuestion':
      // 左邊 2px 細線,縮排照 14px 字算(cardCanvasStyles 的 SUBQ_INDENT)
      model.marks.push({ x: x - line.indent * (INDENT_PX - SUBQ_INDENT), y: y - SUBQ_PAD_Y, w: 2, h: lineHeight + SUBQ_PAD_Y * 2 })
      return
    case 'quote':
      model.marks.push({ x, y: y - 2, w: 2, h: lineHeight + 4 })
      return
    default:
      return
  }
}

// lines[from, to) 的灰線模型。呼叫端拿 getParsedLines + layoutCard 的結果進來
export function buildGreekModel(
  ctx: CanvasRenderingContext2D,
  lines: ParsedLine[],
  wraps: InlineSpan[][][],
  from: number,
  to: number,
  designW: number,
  opts: GreekOptions = {},
): GreekModel {
  const compactEmpty = opts.compactEmpty === true
  const model: GreekModel = { bars: [], heads: [], marks: [], highlights: new Map(), height: 0 }
  let cy = 0
  let prevBottom: number | null = null
  for (let i = from; i < to; i++) {
    const line = lines[i]
    if (line.kind === 'sourceHead') continue
    const style = STYLES[line.kind]
    const m = blockMargins(line, compactEmpty)
    if (prevBottom !== null) cy += collapseMargins(prevBottom, m.top)
    prevBottom = m.bottom
    const h = lineHeightOf(line, wraps[i], compactEmpty)

    if (line.kind === 'divider') {
      model.marks.push({ x: PADDING_LEFT, y: cy + style.lineHeight / 2, w: designW - PADDING_LEFT - PADDING_RIGHT, h: 1 })
      cy += h
      continue
    }
    if (line.spans.length === 0) {
      cy += h
      continue
    }
    let textStartX = PADDING_LEFT + line.indent * INDENT_PX
    pushPrefixMark(model, line, textStartX, cy, style.lineHeight)
    textStartX += prefixWidth(ctx, line, style.fontPx)
    if (line.refs && line.refs.length > 0) {
      // 答案卡小標籤拉遠成一小塊,位置與寬度同近景(cardCanvasQa.drawAnswerChips)
      let chipX = textStartX
      for (const chip of answerChips(ctx, line.refs)) {
        model.marks.push({ x: chipX, y: cy + h + 8, w: chip.w, h: 24 })
        chipX += chip.w + 6
      }
    }
    if (line.kind === 'numbered') {
      // 編號本身也是一小段字:畫成跟內文同高的短灰線
      const markerW = prefixWidth(ctx, line, style.fontPx) - 4
      const barH = style.fontPx * BAR_RATIO
      model.bars.push({ x: textStartX - markerW - 4, y: cy + (style.lineHeight - barH) / 2, w: markerW, h: barH })
    }
    const isHead = line.kind === 'h1' || line.kind === 'h2' || line.kind === 'h3'
    let ly = cy
    for (const vl of wraps[i]) {
      pushVisualLine(ctx, model, vl, textStartX, ly, style.fontPx, style.lineHeight, style.weight, isHead)
      ly += style.lineHeight
    }
    cy += h
  }
  model.height = cy
  return model
}

// 模型快取:同卡、同內文寬、同區段、同選項 → 同一份;Card 物件換掉(編輯)自動失效
type Cached = { key: string; model: GreekModel }
const modelCache = new WeakMap<Card, Cached[]>()

export function greekModelFor(
  ctx: CanvasRenderingContext2D,
  card: Card,
  lines: ParsedLine[],
  wraps: InlineSpan[][][],
  from: number,
  to: number,
  designW: number,
  opts: GreekOptions = {},
): GreekModel {
  const key = `${from}:${to}:${designW}:${opts.compactEmpty ? 'c' : 'x'}`
  let list = modelCache.get(card)
  if (list) {
    for (const c of list) if (c.key === key) return c.model
  } else {
    list = []
    modelCache.set(card, list)
  }
  const model = buildGreekModel(ctx, lines, wraps, from, to, designW, opts)
  // 一張卡最多三個區段(筆記格 / 原文格 / 整張),舊寬度的版本不留
  if (list.length >= 3) list.shift()
  list.push({ key, model })
  return model
}

// Path2D 跟著模型一起活:建一次,之後每幀 fill。測試環境沒有 Path2D,所以延後到第一次畫才建。
// bars 跟 marks 同色,合成一條 path 少一次 fill(每張卡每幀省一個 draw call,幾百張卡就有感)
type Paths = { bars: Path2D | null; heads: Path2D | null; highlights: [string, Path2D][] }
const pathCache = new WeakMap<GreekModel, Paths>()

function toPath(rects: GreekRect[]): Path2D | null {
  if (rects.length === 0) return null
  const p = new Path2D()
  for (const r of rects) p.rect(r.x, r.y, r.w, r.h)
  return p
}

function pathsFor(model: GreekModel): Paths {
  const hit = pathCache.get(model)
  if (hit) return hit
  const paths: Paths = {
    bars: toPath(model.bars.length === 0 ? model.marks : model.bars.concat(model.marks)),
    heads: toPath(model.heads),
    highlights: [],
  }
  model.highlights.forEach((rects, color) => {
    const p = toPath(rects)
    if (p) paths.highlights.push([color, p])
  })
  pathCache.set(model, paths)
  return paths
}

// 把模型畫在 (0, startY) 起的位置。呼叫端已經 translate / scale 到這張卡的設計座標,
// 也已經 clip 好要畫的格子;這裡只負責 fill
export function drawGreek(ctx: CanvasRenderingContext2D, model: GreekModel, startY: number): void {
  if (model.bars.length === 0 && model.heads.length === 0 && model.marks.length === 0) return
  const paths = pathsFor(model)
  ctx.save()
  ctx.translate(0, startY)
  for (const [color, path] of paths.highlights) {
    ctx.fillStyle = color
    ctx.fill(path)
  }
  if (paths.bars) {
    ctx.fillStyle = pal().greekBar
    ctx.fill(paths.bars)
  }
  if (paths.heads) {
    ctx.fillStyle = pal().greekHead
    ctx.fill(paths.heads)
  }
  ctx.restore()
}
