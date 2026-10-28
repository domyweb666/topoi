// Plan B:自寫 canvas markdown renderer(取代 html-to-image snap）
// 目標:medium tier 視覺盡量貼近 high tier (DOM CardView + MarkdownView)
// 對齊 .cardbox-card-body 的 CSS 字級、padding、bullet、quote、heading...
// 每 frame 重新繪製;md → ParsedLine[] 的解析半邊在 cardMarkdownParse.ts
//
// 2026-07-11 M1:量測與斷行全部改在「設計座標」做(fontPx 不乘 zoom),繪製時用
// ctx.translate + ctx.scale(zoom) 一次縮放到螢幕。canvas 文字寬度對 font-size 是
// 線性的,斷行點不隨 zoom 變 — 之前 measure 快取以 zoom 相依的 fontPx 當 key,
// 每個 zoom 刻度(0.01 一格)全面 cache miss,縮放手勢期間逐字 measureText 重跑
// 所有可見卡,一格一頓。

import type { Card } from '../store/cardStore'
import {
  getParsedLines,
  type InlineSpan,
  type LineKind,
  type ParsedLine,
} from './cardMarkdownParse'

// 對齊 App.css 字級 / 行高 / 顏色(2026-07-07:內文 15→16、行高 25→28 對齊 .cardbox-card-body p
// 的 font-size:16px / line-height:1.75,縮小 DOM↔canvas 切換時的文字跳動)
// heading 本來就對齊:h1 28/1.3、h2 22/1.3、h3 18/1.3
const STYLES: Record<LineKind, { fontPx: number; weight: number; lineHeight: number; color: string }> = {
  h1: { fontPx: 28, weight: 700, lineHeight: 36, color: '#0d0d0d' },
  h2: { fontPx: 22, weight: 700, lineHeight: 29, color: '#0d0d0d' },
  h3: { fontPx: 18, weight: 700, lineHeight: 23, color: '#0d0d0d' },
  p: { fontPx: 16, weight: 400, lineHeight: 28, color: '#2a2d33' },
  list: { fontPx: 16, weight: 400, lineHeight: 28, color: '#2a2d33' },
  numbered: { fontPx: 16, weight: 400, lineHeight: 28, color: '#2a2d33' },
  todo: { fontPx: 16, weight: 400, lineHeight: 28, color: '#2a2d33' },
  quote: { fontPx: 16, weight: 400, lineHeight: 28, color: '#5b5b6b' },
  // divider 沒有文字,fontPx 只用來過「縮太遠就不畫」的門檻
  divider: { fontPx: 16, weight: 400, lineHeight: 24, color: '#c9cdd4' },
}

const FONT_FAMILY = '-apple-system, "Segoe UI", "Microsoft JhengHei", sans-serif'
const MONO_FAMILY = '"SF Mono", Consolas, "Courier New", monospace'
// 對齊 .cardbox-card-body 的 padding: 20px 32px 24px(上 20 / 右 32 / 下 24 / 左 32)
const PADDING_TOP = 20
const PADDING_BOTTOM = 24
const PADDING_LEFT = 32
const PADDING_RIGHT = 32

// DOM 卡頂部工具列(.cardbox-card-toolbar)的預留高度 = 8+26+8 ≈ 42px(= COLLAPSED_HEIGHT)。
// 工具列 position:relative + flex-shrink:0,即使 hover 才顯示,空間永遠佔著把內文往下推。
// canvas 沒這塊 chrome,若不補這段偏移,拉遠(canvas tier)時內文會整體上移 42px(跟 DOM 對不上)。
export const CARD_HEADER_H = 42
const INDENT_PX = 22 // 每層 indent 縮排(對齊 .cardbox-edit-li margin-left)

// measureText 結果快取:key = `${font}|${text}` → width。
// 量測一律在設計座標(fontPx 是 STYLES 的固定字級,不乘 zoom),key 與 zoom 無關,
// 縮放期間全部命中;font 變體只有 kind × bold/italic/code 幾種組合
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

// 用 measureText 算 span 在指定 font 下的真實寬度
function spanFont(span: InlineSpan, baseWeight: number, fontPx: number): string {
  const weight = span.bold ? 700 : baseWeight
  const family = span.code ? MONO_FAMILY : FONT_FAMILY
  const italic = span.italic ? 'italic ' : ''
  return `${italic}${weight} ${fontPx}px ${family}`
}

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

// 不畫、只算 prefix 會佔掉的寬度(設計 px)。常數要跟 drawLinePrefix 的回傳值一致,
// layout 靠它決定每行的斷行寬度
function prefixWidth(ctx: CanvasRenderingContext2D, line: ParsedLine, fontPx: number): number {
  switch (line.kind) {
    case 'list':
      return 14
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      return measure(ctx, marker, `400 ${fontPx}px ${FONT_FAMILY}`) + 4
    }
    case 'todo':
      return fontPx * 0.85 + 6
    case 'quote':
      return 3 + 8
    default:
      return 0
  }
}

// 對每個 parsed line 算斷行後的 visual lines(索引對齊 getParsedLines 的結果)
function layoutCard(ctx: CanvasRenderingContext2D, card: Card, contentW: number): InlineSpan[][][] {
  const cached = wrapCache.get(card)
  if (cached && cached.width === contentW) return cached.wraps
  const lines = getParsedLines(card)
  const wraps: InlineSpan[][][] = lines.map((line) => {
    if (line.spans.length === 0) return []
    const style = STYLES[line.kind]
    const maxW = contentW - line.indent * INDENT_PX - prefixWidth(ctx, line, style.fontPx)
    return wrapSpans(ctx, line.spans, maxW, style.weight, style.fontPx)
  })
  wrapCache.set(card, { width: contentW, wraps })
  return wraps
}

// 主繪圖:在 (sx, sy) 起始點、給定 sw × sh 的卡片區域內畫 markdown
// zoom = 螢幕縮放。量測 / 斷行全在設計座標(見檔頭註解),繪製用 ctx transform 縮放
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
  // 設計座標尺寸。designW 四捨五入消掉 sw/zoom 的浮點雜訊(sw = p.width * zoom
  // 再除回來會差 1e-13 級),不然 wrapCache 的 width 比對在每個 zoom 刻度都 miss
  const designW = Math.round(sw / zoom)
  const designH = sh / zoom
  const contentW = designW - PADDING_LEFT - PADDING_RIGHT
  const usableH = designH - CARD_HEADER_H - PADDING_TOP - PADDING_BOTTOM
  if (contentW * zoom < 20 || usableH < STYLES.p.lineHeight) return

  const lines = getParsedLines(card)
  const wraps = layoutCard(ctx, card, contentW)

  // 之後全部以設計座標畫,由 transform 縮放到螢幕。save/restore 順便隔離
  // font / fillStyle / strokeStyle / lineWidth,不外漏給 CanvasLayer 畫下一張卡的邊框
  ctx.save()
  ctx.translate(sx, sy)
  ctx.scale(zoom, zoom)

  let cy = CARD_HEADER_H + PADDING_TOP // 頂部工具列預留(對齊 DOM,內文從這下面才開始)
  const yLimit = designH - PADDING_BOTTOM

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const style = STYLES[line.kind]
    // 跳畫門檻仍以「螢幕字級」判斷:縮太遠字太小不畫,但仍佔行高位置(避免後面行錯位)
    if (style.fontPx * zoom < 4) {
      cy += style.lineHeight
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

    // prefix:bullet / numbered / todo / quote
    textStartX += drawLinePrefix(ctx, line, textStartX, cy, style.fontPx, style.lineHeight, style.color, zoom)

    // 空 spans → 視為空行,只佔一行高度(不畫任何東西)
    if (line.spans.length === 0) {
      cy += style.lineHeight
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
    // heading 之後加底部 margin,模擬 DOM CSS 的 margin-bottom
    cy += bottomMargin(line.kind)
    if (cy > yLimit) break
  }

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
      // 對齊 .cardbox-edit-li::before:9×9px 品牌綠圓點;第一層實心、子層空心(多米 2026-09-11)
      ctx.beginPath()
      if (line.indent > 0) {
        ctx.strokeStyle = '#8b5a71'
        ctx.lineWidth = 2
        ctx.arc(x + 4.5, y + lineHeight / 2, 3.5, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        ctx.fillStyle = '#8b5a71'
        ctx.arc(x + 4.5, y + lineHeight / 2, 4.5, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = textColor
      return 18
    }
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      const font = `400 ${fontPx}px ${FONT_FAMILY}`
      ctx.font = font
      ctx.fillStyle = textColor
      ctx.textBaseline = 'top'
      ctx.fillText(marker, x, y)
      return measure(ctx, marker, font) + 4
    }
    case 'todo': {
      const boxSize = fontPx * 0.85
      const boxY = y + (lineHeight - boxSize) / 2
      ctx.strokeStyle = '#9ca3af'
      // 線寬會被 scale(zoom) 放大縮小,除回去維持螢幕 1px(跟改設計座標前一致)
      ctx.lineWidth = 1 / zoom
      ctx.strokeRect(x, boxY, boxSize, boxSize)
      if (line.checked) {
        ctx.fillStyle = '#2a2d33'
        ctx.font = `${fontPx * 0.9}px ${FONT_FAMILY}`
        ctx.textBaseline = 'top'
        ctx.fillText('✓', x + 1, boxY - 2)
      }
      ctx.fillStyle = textColor
      return boxSize + 6
    }
    case 'quote': {
      // 左側 3px 灰條
      ctx.fillStyle = '#d1d5db'
      ctx.fillRect(x, y + 3, 3, lineHeight - 6)
      ctx.fillStyle = textColor
      return 3 + 8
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
  style: { weight: number; color: string },
): void {
  let x = startX
  ctx.textBaseline = 'top'
  for (const span of spans) {
    const font = spanFont(span, style.weight, fontPx)
    const w = measure(ctx, span.text, font)

    // background(highlight / code)
    if (span.highlight) {
      ctx.fillStyle = '#fef3c7'
      ctx.fillRect(x, y + 2, w, fontPx + 4)
    }
    if (span.code) {
      ctx.fillStyle = '#f3f4f6'
      ctx.fillRect(x - 2, y + 2, w + 4, fontPx + 4)
    }

    ctx.font = font
    ctx.fillStyle = style.color
    ctx.fillText(span.text, x, y)
    x += w
  }
}
