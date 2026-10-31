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
import { CARD_HEADER_H } from './cardHeaderH'
import {
  getParsedLines,
  type InlineSpan,
  type LineKind,
  type ParsedLine,
} from './cardMarkdownParse'

// 對齊白板卡的字級(2026-11-01 照 theme-apple.css 2026-10-31 第五輪那組,並在 Chromium 量過
// computed style:h1 16/25.6、h2 15/24、h3 14/22.4、內文 14/22.4、行高 1.6、段距 0)。
// 之前還停在 2026-07-07 的 16/28、h1 28/36,跨過 zoom 0.4 整張卡的字會換一種長相
// (docs/feel-audit-2026-10-31.md 實測第 3 條)
const STYLES: Record<LineKind, { fontPx: number; weight: number; lineHeight: number; color: string }> = {
  h1: { fontPx: 16, weight: 700, lineHeight: 25.6, color: '#1d1d1f' },
  h2: { fontPx: 15, weight: 700, lineHeight: 24, color: '#1d1d1f' },
  h3: { fontPx: 14, weight: 700, lineHeight: 22.4, color: '#1d1d1f' },
  p: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#3a3a3c' },
  list: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#3a3a3c' },
  numbered: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#3a3a3c' },
  todo: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#3a3a3c' },
  quote: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#5b5b6b' },
  // divider 沒有文字,fontPx 只用來過「縮太遠就不畫」的門檻
  divider: { fontPx: 14, weight: 400, lineHeight: 22.4, color: '#c9cdd4' },
}

// 跟 theme-apple.css 的 --ap-font 同一串,斷行點才會跟 DOM 落在同一個字
const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", "Segoe UI Variable Text", "Segoe UI", "Noto Sans TC", "Microsoft JhengHei", sans-serif'
const MONO_FAMILY = '"SF Mono", Consolas, "Courier New", monospace'
// 對齊 .cardbox-card .cardbox-card-body 的 padding: 18px 22px 20px
const PADDING_TOP = 18
const PADDING_BOTTOM = 20
const PADDING_LEFT = 22
const PADDING_RIGHT = 22

// 工具列佔的高度在 cardHeaderH.ts(一般卡 43 / 筆記卡 31),內文從它下面才開始
const INDENT_PX = 19.6 // 每層 indent 縮排(對齊 .cardbox-edit-li 的 margin-left: 1.4em,14px 字)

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

// 對齊 DOM CSS(theme-apple.css):h1 margin 0 0 4px;h2 / h3 margin 0.4em 0 0;段落 0;
// blockquote 是 App.css 的 margin 0.5em 0 + padding 2px 0,量出來上下各 9px
function topMargin(kind: LineKind): number {
  switch (kind) {
    case 'h2':
      return 6
    case 'h3':
      return 5.6
    case 'quote':
      return 9
    default:
      return 0
  }
}
function bottomMargin(kind: LineKind): number {
  switch (kind) {
    case 'h1':
      return 4
    case 'quote':
      return 9
    default:
      return 0
  }
}

// 用 measureText 算 span 在指定 font 下的真實寬度。
// 粗體在 DOM 是 strong { font-weight: 600 }(量過),標題本身 700 就維持 700
function spanFont(span: InlineSpan, baseWeight: number, fontPx: number): string {
  const weight = span.bold ? Math.max(600, baseWeight) : baseWeight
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
    // 清單三種在 DOM 都是 .cardbox-edit-li 的 padding-left: 22px,文字一律從 22 起
    case 'list':
    case 'todo':
      return LIST_PREFIX_W
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      return Math.max(LIST_PREFIX_W, measure(ctx, marker, `400 ${fontPx}px ${FONT_FAMILY}`) + 4)
    }
    case 'quote':
      // blockquote:border-left 2px + padding-left 12px
      return QUOTE_PREFIX_W
    default:
      return 0
  }
}
const LIST_PREFIX_W = 22
const QUOTE_PREFIX_W = 14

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

  let cy = headerH + PADDING_TOP // 頂部工具列預留(對齊 DOM,內文從這下面才開始)
  const yLimit = designH - PADDING_BOTTOM

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const style = STYLES[line.kind]
    // 區塊上緣的 margin(h2 / h3 / quote),跟 DOM 一樣先佔掉
    cy += topMargin(line.kind)
    // 跳畫門檻仍以「螢幕字級」判斷:縮太遠字太小不畫,但仍佔行高位置(避免後面行錯位)
    if (style.fontPx * zoom < 4) {
      cy += style.lineHeight + bottomMargin(line.kind)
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
      // 對齊 .cardbox-edit-li::before(theme-apple.css):8×8 藕荷圓點,left 5 / top 7,
      // 也就是圓心在 (9, 11);第一層實心、子層 2px 空心環(多米 2026-09-11)
      ctx.beginPath()
      if (line.indent > 0) {
        ctx.strokeStyle = '#8b5a71'
        ctx.lineWidth = 2
        ctx.arc(x + 9, y + 11, 3, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        ctx.fillStyle = '#8b5a71'
        ctx.arc(x + 9, y + 11, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = textColor
      return LIST_PREFIX_W
    }
    case 'numbered': {
      const marker = `${line.numberedIndex ?? 1}.`
      const font = `400 ${fontPx}px ${FONT_FAMILY}`
      ctx.font = font
      ctx.fillStyle = textColor
      ctx.textBaseline = 'top'
      ctx.fillText(marker, x, y)
      return Math.max(LIST_PREFIX_W, measure(ctx, marker, font) + 4)
    }
    case 'todo': {
      const boxSize = fontPx * 0.85
      const boxY = y + (lineHeight - boxSize) / 2
      ctx.strokeStyle = '#9ca3af'
      // 線寬會被 scale(zoom) 放大縮小,除回去維持螢幕 1px(跟改設計座標前一致)
      ctx.lineWidth = 1 / zoom
      ctx.strokeRect(x + 2, boxY, boxSize, boxSize)
      if (line.checked) {
        ctx.fillStyle = '#3a3a3c'
        ctx.font = `${fontPx * 0.9}px ${FONT_FAMILY}`
        ctx.textBaseline = 'top'
        ctx.fillText('✓', x + 3, boxY - 2)
      }
      ctx.fillStyle = textColor
      return LIST_PREFIX_W
    }
    case 'quote': {
      // 對齊 .cardbox-card-body blockquote:左側 2px 灰條(#c8c8d0),上下 padding 2px 已算進
      // topMargin / bottomMargin,條子就畫滿整行外加那 2px
      ctx.fillStyle = '#c8c8d0'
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
