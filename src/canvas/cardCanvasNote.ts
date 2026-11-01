import type { Card } from '../store/cardStore'
import { getParsedLines, type ParsedLine } from './cardMarkdownParse'
import { drawCardContent, drawLines, layoutCard, measureLines } from './cardCanvasRenderer'
import { FONT_FAMILY, PADDING_LEFT, PADDING_RIGHT, STYLES } from './cardCanvasStyles'
import { cardLayout } from '../card/cardLayout'
import { sourcePaneFill } from '../card/cardColors'

// 筆記卡(有原文區)在遠景 canvas 層的三格版位(2026-11-01,docs/feel-audit-2026-10-31.md 3b)。
// 多米的卡大多是三格筆記卡;以前 canvas 層把它畫成一張平的 markdown,拉遠到 0.4 以下
// 整張卡換一種長相。這裡照 SplitCardBody 的 flex 版位重算:標題帶、筆記格、原文格(標題列 + 內文)。
//
// 數字全部是 Chromium 量到的 computed style(scripts/feel-probes/measure-note.mjs):
// 標題格 padding 2 / 14 + 1px 底線;筆記格 padding 10 22 14;原文標題列 38.8(1 + 8 + 20.8 + 8 + 1);
// 原文內文 padding 4 22 14;原文格 flex: 1 0 min(--cb-source-h, 55%),筆記格 flex: 0 1 auto(可縮)
// export 的那幾個給找路層(cardCanvasWayfinding)共用:同一張卡拉遠換畫法,格子的位置與顏色不能變
export const TITLE_PAD_TOP = 2
export const TITLE_PAD_BOTTOM = 14
export const TITLE_BORDER = 1
export const NOTES_PAD_TOP = 10
export const NOTES_PAD_BOTTOM = 14
export const SRC_HEAD_H = 38.8
export const SRC_BODY_PAD_TOP = 4
const SRC_BODY_PAD_BOTTOM = 14
export const SRC_BASIS_MAX_RATIO = 0.55
export const COLLAPSED_GAP = 12
const COLLAPSED_RADIUS = 9
export const BAND = 'rgba(139, 90, 113, 0.07)' // --cb-note-band
const HEAD_BAND = 'rgba(139, 90, 113, 0.08)' // .cardbox-source-head
export const BORDER = 'rgba(60, 60, 67, 0.14)' // --hb-border
const SRC_BORDER = '#e2e4e2'
export const SRC_PAPER = '#fbfaf8'
const SRC_TEXT = '#6e4459' // --cb-accent-deep
const CHEVRON_PX = 9
const CHEVRON_GAP = 8

export function sourceHeadIndex(lines: ParsedLine[]): number {
  for (let i = 0; i < lines.length; i++) if (lines[i].kind === 'sourceHead') return i
  return -1
}

// 遠景畫一張卡的入口:有原文區走三格;第一行是 H1 的標題帶卡走同一套少第三格(2026-11-01);
// 其餘走一般 markdown(cardCanvasRenderer)。
// sourcePaneH = 這張卡的原文格高度(metadata.sourcePaneH,沒有就全域 uiStore.sourcePaneH)
export function drawCard(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  headerH: number,
  sourcePaneH: number,
): void {
  if (!card.md) return
  const lines = getParsedLines(card)
  const srcIdx = sourceHeadIndex(lines)
  // 問題集卡遠景也先畫成標題帶 + 內文(模組的標頭與底色遠景還沒畫,問題行是一般子彈)
  const layout = cardLayout(card)
  const titled = srcIdx < 0 && (layout === 'titled' || layout === 'qa')
  if (srcIdx < 0 && !titled) {
    drawCardContent(ctx, card, sx, sy, sw, sh, zoom, headerH)
    return
  }
  const designW = Math.round(sw / zoom)
  const designH = sh / zoom
  const contentW = designW - PADDING_LEFT - PADDING_RIGHT
  if (contentW * zoom < 20 || designH <= headerH) return
  const wraps = layoutCard(ctx, card, contentW)
  const tooSmall = STYLES.p.fontPx * zoom < 4 // 字太小只畫格子,不畫字

  const hasTitle = lines[0]?.kind === 'h1'
  const titleRows = hasTitle ? Math.max(1, wraps[0].length) : 0
  const titleH = TITLE_PAD_TOP + titleRows * STYLES.h1.lineHeight + TITLE_PAD_BOTTOM + TITLE_BORDER
  const notesFrom = hasTitle ? 1 : 0
  const bodyH = designH - headerH
  const notesTop = headerH + titleH

  ctx.save()
  ctx.translate(sx, sy)
  ctx.scale(zoom, zoom)

  // 標題帶:工具列到標題格底是同一塊色帶(DOM 的工具列也套 --cb-note-band),底下一條線
  ctx.fillStyle = BAND
  ctx.fillRect(0, 0, designW, notesTop - TITLE_BORDER)
  ctx.fillStyle = BORDER
  ctx.fillRect(0, notesTop - TITLE_BORDER, designW, TITLE_BORDER)
  if (hasTitle && !tooSmall) {
    drawLines(ctx, lines, wraps, 0, 1, designW, headerH + TITLE_PAD_TOP, notesTop, zoom)
  }

  if (titled) {
    // 標題帶卡:第二格吃滿到卡片底,沒有原文面板
    if (tooSmall) return void ctx.restore()
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, notesTop, designW, designH - notesTop)
    ctx.clip()
    drawLines(ctx, lines, wraps, notesFrom, lines.length, designW, notesTop + NOTES_PAD_TOP, designH - NOTES_PAD_BOTTOM, zoom)
    ctx.restore()
  } else if (lines[srcIdx].collapsed) {
    // 原文收合:筆記格吃滿到卡片底,「▶ 原文」是筆記最後一條小面板(DOM 的 .cardbox-source 收合樣)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, notesTop, designW, designH - notesTop)
    ctx.clip()
    let y = notesTop + NOTES_PAD_TOP
    if (tooSmall) y += measureLines(lines, wraps, notesFrom, srcIdx)
    else y = drawLines(ctx, lines, wraps, notesFrom, srcIdx, designW, y, designH - NOTES_PAD_BOTTOM, zoom)
    const panelY = y + COLLAPSED_GAP
    if (panelY + SRC_HEAD_H <= designH) drawSourceHead(ctx, panelY, designW, true, tooSmall)
    ctx.restore()
  } else {
    const notesNatural = NOTES_PAD_TOP + measureLines(lines, wraps, notesFrom, srcIdx) + NOTES_PAD_BOTTOM
    const basis = Math.min(sourcePaneH, SRC_BASIS_MAX_RATIO * bodyH)
    const srcH = Math.min(bodyH - TITLE_BORDER, Math.max(basis, bodyH - titleH - notesNatural))
    const notesH = Math.max(0, bodyH - titleH - srcH)
    if (!tooSmall && notesH > NOTES_PAD_TOP) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, notesTop, designW, notesH)
      ctx.clip()
      drawLines(ctx, lines, wraps, notesFrom, srcIdx, designW, notesTop + NOTES_PAD_TOP, notesTop + notesH, zoom)
      ctx.restore()
    }
    const srcTop = notesTop + notesH
    ctx.fillStyle = sourcePaneFill(card.metadata.color) ?? SRC_PAPER
    ctx.fillRect(0, srcTop, designW, srcH)
    drawSourceHead(ctx, srcTop, designW, false, tooSmall)
    const bodyTop = srcTop + SRC_HEAD_H
    if (!tooSmall && srcH - SRC_HEAD_H > SRC_BODY_PAD_TOP) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, bodyTop, designW, srcH - SRC_HEAD_H)
      ctx.clip()
      drawLines(
        ctx, lines, wraps, srcIdx + 1, lines.length, designW,
        bodyTop + SRC_BODY_PAD_TOP, srcTop + srcH - SRC_BODY_PAD_BOTTOM, zoom,
        { compactEmpty: true },
      )
      ctx.restore()
    }
  }
  ctx.restore()
}

// 原文標題列。展開:上緣一條線、帶子、底線,貼滿卡寬;收合:圓角小面板(跟 DOM 的 .cardbox-source 收合樣)。
// 找路層也用(tooSmall 恆為 true,只要帶子不要字)
export function drawSourceHead(ctx: CanvasRenderingContext2D, y: number, w: number, collapsed: boolean, tooSmall: boolean): void {
  if (collapsed) {
    ctx.beginPath()
    ctx.roundRect(0.5, y + 0.5, w - 1, SRC_HEAD_H - 1, COLLAPSED_RADIUS)
    ctx.fillStyle = HEAD_BAND
    ctx.fill()
    ctx.strokeStyle = SRC_BORDER
    ctx.lineWidth = 1
    ctx.stroke()
  } else {
    ctx.fillStyle = BORDER
    ctx.fillRect(0, y, w, 1)
    ctx.fillStyle = HEAD_BAND
    ctx.fillRect(0, y + 1, w, SRC_HEAD_H - 2)
    ctx.fillStyle = SRC_BORDER
    ctx.fillRect(0, y + SRC_HEAD_H - 1, w, 1)
  }
  if (tooSmall) return
  ctx.fillStyle = SRC_TEXT
  ctx.textBaseline = 'top'
  ctx.font = `${CHEVRON_PX}px ${FONT_FAMILY}`
  ctx.fillText(collapsed ? '▶' : '▼', PADDING_LEFT, y + (SRC_HEAD_H - CHEVRON_PX) / 2)
  const s = STYLES.sourceHead
  ctx.font = `${s.weight} ${s.fontPx}px ${FONT_FAMILY}`
  ctx.fillText('原文', PADDING_LEFT + CHEVRON_PX + CHEVRON_GAP, y + 1 + (SRC_HEAD_H - 2 - s.lineHeight) / 2)
}
