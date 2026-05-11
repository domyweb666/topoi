// Plan B:自寫 canvas markdown renderer(取代 html-to-image snap）
// 目標:medium tier 視覺盡量貼近 high tier (DOM CardView + MarkdownView)
// 對齊 .cardbox-card-body 的 CSS 字級、padding、bullet、quote、heading...
// 每 frame 重新繪製,WeakMap 快取「parsed lines」避免重複 parse

import type { Card } from '../store/cardStore'

// 對齊 App.css 字級 / 行高 / 顏色
type LineKind = 'h1' | 'h2' | 'h3' | 'p' | 'list' | 'numbered' | 'todo' | 'quote'
interface InlineSpan {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
}
interface ParsedLine {
  kind: LineKind
  spans: InlineSpan[]
  indent: number
  checked?: boolean
  numberedIndex?: number
}

const STYLES: Record<LineKind, { fontPx: number; weight: number; lineHeight: number; color: string }> = {
  h1: { fontPx: 28, weight: 700, lineHeight: 36, color: '#0d0d0d' },
  h2: { fontPx: 22, weight: 700, lineHeight: 29, color: '#0d0d0d' },
  h3: { fontPx: 18, weight: 700, lineHeight: 23, color: '#0d0d0d' },
  p: { fontPx: 15, weight: 400, lineHeight: 25, color: '#2a2d33' },
  list: { fontPx: 15, weight: 400, lineHeight: 25, color: '#2a2d33' },
  numbered: { fontPx: 15, weight: 400, lineHeight: 25, color: '#2a2d33' },
  todo: { fontPx: 15, weight: 400, lineHeight: 25, color: '#2a2d33' },
  quote: { fontPx: 15, weight: 400, lineHeight: 25, color: '#5b5b6b' },
}

const FONT_FAMILY = '-apple-system, "Segoe UI", "Microsoft JhengHei", sans-serif'
const MONO_FAMILY = '"SF Mono", Consolas, "Courier New", monospace'
// 對齊 .cardbox-card-body 的 padding(16/28/20/20),取上 padding 為基準
const PADDING_TOP = 16
const PADDING_BOTTOM = 20
const PADDING_LEFT = 20
const PADDING_RIGHT = 28
const INDENT_PX = 22 // 每層 indent 縮排(對齊 .cardbox-edit-li margin-left)

// measureText 結果快取:key = `${font}|${text}` → width。
// canvas measureText 不算特別貴,但 5000 卡 × 多 span × 多 wrap = 上萬次,快取後幾乎零成本
const measureCache = new Map<string, number>()
const MAX_MEASURE_CACHE = 5000
function measure(ctx: CanvasRenderingContext2D, text: string, font: string): number {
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

// 行內 marks:**bold**, `code`, *italic*, ==highlight==, [[wikilink|alias]]
const INLINE_RE =
  /(\*\*([^*\n]+?)\*\*|`([^`\n]+?)`|\*([^*\n]+?)\*|==(?:\[[gybpo]\])?([^=\n]+?)==|\[\[([a-zA-Z0-9_-]+)(?:\|([^\]]+))?\]\])/g

function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = []
  let last = 0
  let m: RegExpExecArray | null
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > last) spans.push({ text: stripMisc(text.slice(last, m.index)) })
    if (m[2] !== undefined) spans.push({ text: m[2], bold: true })
    else if (m[3] !== undefined) spans.push({ text: m[3], code: true })
    else if (m[4] !== undefined) spans.push({ text: m[4], italic: true })
    else if (m[5] !== undefined) spans.push({ text: m[5], highlight: true })
    else if (m[6] !== undefined) spans.push({ text: m[7] || m[6] }) // wikilink alias 或 id
    last = m.index + m[0].length
  }
  if (last < text.length) {
    const tail = stripMisc(text.slice(last))
    if (tail) spans.push({ text: tail })
  }
  return spans.filter((s) => s.text.length > 0)
}

// 剝其餘 token:~~strike~~ 簡化成純文字、HTML <details>/<summary> 拿掉
function stripMisc(s: string): string {
  return s
    .replace(/~~/g, '')
    .replace(/<\/?details(?:\s+open)?>/gi, '')
    .replace(/<\/?summary>/gi, '')
}

function parseLines(md: string): ParsedLine[] {
  const out: ParsedLine[] = []
  let numbered = 0
  for (const raw of md.split('\n')) {
    const indentMatch = /^( *)/.exec(raw)
    const leadingSpaces = indentMatch?.[1].length ?? 0
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    const stripped = raw.slice(leadingSpaces)

    let kind: LineKind = 'p'
    let body = stripped
    let checked: boolean | undefined
    let numberedIndex: number | undefined

    if (stripped.startsWith('### ')) {
      kind = 'h3'
      body = stripped.slice(4)
      numbered = 0
    } else if (stripped.startsWith('## ')) {
      kind = 'h2'
      body = stripped.slice(3)
      numbered = 0
    } else if (stripped.startsWith('# ')) {
      kind = 'h1'
      body = stripped.slice(2)
      numbered = 0
    } else if (stripped.startsWith('> ')) {
      kind = 'quote'
      body = stripped.slice(2)
      numbered = 0
    } else {
      const todoMatch = /^- \[( |x|X)\] (.*)$/.exec(stripped)
      const numberedMatch = /^(\d+)\. (.*)$/.exec(stripped)
      const listMatch = /^[-*+] (.*)$/.exec(stripped)
      if (todoMatch) {
        kind = 'todo'
        checked = todoMatch[1].toLowerCase() === 'x'
        body = todoMatch[2]
        numbered = 0
      } else if (numberedMatch) {
        kind = 'numbered'
        body = numberedMatch[2]
        numbered += 1
        numberedIndex = numbered
      } else if (listMatch) {
        kind = 'list'
        body = listMatch[1]
        numbered = 0
      } else {
        numbered = 0
      }
    }

    const trimmed = body.trim()
    if (!trimmed) {
      // 空行也保留 — DOM 中 markdown 段落間的空行會產生 1 個段落高的 vertical space,
      // 不保留會讓 canvas 看起來比 DOM 緊密(內容擠在一起)
      out.push({ kind: 'p', indent: 0, spans: [] })
      numbered = 0
      continue
    }
    out.push({ kind, indent, checked, numberedIndex, spans: parseInline(trimmed) })
  }
  return out
}

// 對齊 DOM CSS:.cardbox-card-body h1 { margin-bottom: 14px } / h2,h3 { margin-bottom: 0.3em }
// 段落 margin 在 CSS 是 0.5em(會 collapse),簡化只給 heading 加底部間距
function bottomMargin(kind: LineKind): number {
  switch (kind) {
    case 'h1':
      return 14
    case 'h2':
      return 8
    case 'h3':
      return 6
    default:
      return 0
  }
}

// WeakMap 快取 parse 結果,Card 物件變動(編輯 → 新 Card object)會自動失效
const parseCache = new WeakMap<object, ParsedLine[]>()
function getParsedLines(card: Card): ParsedLine[] {
  const cached = parseCache.get(card)
  if (cached) return cached
  const lines = parseLines(card.md)
  parseCache.set(card, lines)
  return lines
}

// 用 measureText 算 span 在指定 font 下的真實寬度
function spanFont(span: InlineSpan, baseWeight: number, fontPx: number): string {
  const weight = span.bold ? 700 : baseWeight
  const family = span.code ? MONO_FAMILY : FONT_FAMILY
  const italic = span.italic ? 'italic ' : ''
  return `${italic}${weight} ${fontPx}px ${family}`
}

// 把 span 流按 max width 切成多個 visual line(每行各自一組 span)
// 用 measureText 做 char-by-char accumulate,wrap 點跟 DOM 接近(雖然 DOM 用 word-aware 演算法)
function wrapSpans(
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

// 主繪圖:在 (sx, sy) 起始點、給定 sw × sh 的卡片區域內畫 markdown
// zoom = 螢幕縮放,用來把 design px 轉成螢幕 px
export function drawCardContent(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
): void {
  if (!card.md) return
  const padTop = PADDING_TOP * zoom
  const padBottom = PADDING_BOTTOM * zoom
  const padLeft = PADDING_LEFT * zoom
  const padRight = PADDING_RIGHT * zoom
  const usableW = sw - padLeft - padRight
  const usableH = sh - padTop - padBottom
  if (usableW < 20 || usableH < STYLES.p.lineHeight * zoom) return

  const lines = getParsedLines(card)
  let cy = sy + padTop
  const yLimit = sy + sh - padBottom

  for (const line of lines) {
    const style = STYLES[line.kind]
    const fontPx = style.fontPx * zoom
    const lineHeight = style.lineHeight * zoom
    if (fontPx < 4) {
      // 字太小不畫,但仍佔行高位置(避免後面行錯位)
      cy += lineHeight
      if (cy > yLimit) break
      continue
    }

    const indentPx = line.indent * INDENT_PX * zoom
    let textStartX = sx + padLeft + indentPx

    // prefix:bullet / numbered / todo / quote
    const prefixW = drawLinePrefix(ctx, line, textStartX, cy, fontPx, lineHeight, style.color, zoom)
    textStartX += prefixW

    // 空 spans → 視為空行,只佔一行高度(不畫任何東西)
    if (line.spans.length === 0) {
      cy += lineHeight
      if (cy > yLimit) break
      continue
    }

    // wrap inline spans 成 visual lines(用 measureText 算真實寬度,wrap 點接近 DOM)
    const visualLines = wrapSpans(ctx, line.spans, sx + sw - padRight - textStartX, style.weight, fontPx)
    for (const vl of visualLines) {
      if (cy + lineHeight > yLimit) {
        cy = yLimit + 1 // 標記已滿
        break
      }
      drawSpans(ctx, vl, textStartX, cy, fontPx, style, zoom)
      cy += lineHeight
    }
    // heading 之後加底部 margin,模擬 DOM CSS 的 margin-bottom
    cy += bottomMargin(line.kind) * zoom
    if (cy > yLimit) break
  }
}

// 畫 bullet / numbered / todo / quote 的 prefix,回傳 prefix 寬度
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
      // 對齊 .cardbox-edit-li::before:5×5px 實心圓,left 8px
      const dotR = 2.5 * zoom
      const dotX = x + 4 * zoom
      const dotY = y + lineHeight / 2
      ctx.fillStyle = '#2a2d33'
      ctx.beginPath()
      ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = textColor
      return 14 * zoom
    }
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      const font = `400 ${fontPx}px ${FONT_FAMILY}`
      ctx.font = font
      ctx.fillStyle = textColor
      ctx.textBaseline = 'top'
      ctx.fillText(marker, x, y)
      return measure(ctx, marker, font) + 4 * zoom
    }
    case 'todo': {
      const boxSize = fontPx * 0.85
      const boxY = y + (lineHeight - boxSize) / 2
      ctx.strokeStyle = '#9ca3af'
      ctx.lineWidth = 1
      ctx.strokeRect(x, boxY, boxSize, boxSize)
      if (line.checked) {
        ctx.fillStyle = '#2a2d33'
        ctx.font = `${fontPx * 0.9}px ${FONT_FAMILY}`
        ctx.textBaseline = 'top'
        ctx.fillText('✓', x + 1 * zoom, boxY - 2 * zoom)
      }
      ctx.fillStyle = textColor
      return boxSize + 6 * zoom
    }
    case 'quote': {
      // 左側 3px 灰條
      const barW = 3 * zoom
      ctx.fillStyle = '#d1d5db'
      ctx.fillRect(x, y + 3 * zoom, barW, lineHeight - 6 * zoom)
      ctx.fillStyle = textColor
      return barW + 8 * zoom
    }
    default:
      return 0
  }
}

// 畫一條 visual line 內的所有 spans(可能含 bold/italic/code/highlight)
function drawSpans(
  ctx: CanvasRenderingContext2D,
  spans: InlineSpan[],
  startX: number,
  y: number,
  fontPx: number,
  style: { weight: number; color: string },
  zoom: number,
): void {
  let x = startX
  ctx.textBaseline = 'top'
  for (const span of spans) {
    const font = spanFont(span, style.weight, fontPx)
    const w = measure(ctx, span.text, font)

    // background(highlight / code)
    if (span.highlight) {
      ctx.fillStyle = '#fef3c7'
      ctx.fillRect(x, y + 2 * zoom, w, fontPx + 4 * zoom)
    }
    if (span.code) {
      ctx.fillStyle = '#f3f4f6'
      ctx.fillRect(x - 2, y + 2 * zoom, w + 4, fontPx + 4 * zoom)
    }

    ctx.font = font
    ctx.fillStyle = style.color
    ctx.fillText(span.text, x, y)
    x += w
  }
}
