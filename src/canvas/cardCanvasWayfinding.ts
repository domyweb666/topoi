// 找路層:zoom 跌破 DOM 門檻(foveaIds 的遲滯 0.72 / 0.78)之後,canvas 畫一張卡的方式
// (2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期)。
//
// 多米找卡靠標題跟位置。以前中景整張卡等比縮小,標題 16 × 0.3 ≈ 5px 讀不到;這裡改成地圖的做法:
// 框、底色、三格色帶照 zoom 等比縮(位置與形狀是空間記憶的錨),標題用螢幕字級畫(33 × zoom,最小 10px,見
// cardCanvasTitle.titleOwnPx)、擠不下就「…」,內文換成灰線(cardCanvasGreek)。標題字級在完整卡片的門檻處
// 跟 DOM 的 h1 一樣大,兩層切換不跳字級。
//
// 每個部件各自有「螢幕上夠大才畫」的門檻,所以沒有 0.2 那條硬邊界:卡片越小部件越少,
// 最後只剩 CanvasLayer 畫的色塊。
import type { Card } from '../store/cardStore'
import { cardLayout } from '../card/cardLayout'
import { getParsedLines, type InlineSpan, type ParsedLine } from './cardMarkdownParse'
import { layoutCard } from './cardCanvasRenderer'
import { PADDING_LEFT, PADDING_RIGHT, PADDING_TOP, STYLES } from './cardCanvasStyles'
import {
  NOTES_PAD_BOTTOM,
  NOTES_PAD_TOP,
  SRC_BODY_PAD_TOP,
  SRC_HEAD_H,
  TITLE_BORDER,
  TITLE_PAD_BOTTOM,
  TITLE_PAD_TOP,
  sourceHeadIndex,
} from './cardCanvasNote'
import { drawGreek, greekModelFor } from './cardCanvasGreek'
import { qaListTop, qaStartIndex } from './cardCanvasQa'
import {
  BADGE_H,
  BADGE_MIN_H,
  BADGE_MIN_W,
  backlinkBadgeFor,
  badgeWidth,
  drawBadge,
  topBadgeFor,
} from './cardCanvasBadges'
import {
  TITLE_PX,
  drawTitleLines,
  titleLinesFor,
  titleMeasure,
  titleMetrics,
  wayfindingTitle,
} from './cardCanvasTitle'
import { drawTitleBlock, layoutTitleBlock, titleLayoutFrame, type TitleBlock } from './cardCanvasTitleBlock'

// 卡片窄於這個螢幕寬就只剩白卡片(標題、灰線、角標都不畫):兩邊各 6 的內距 + 24px 字寬
// (定的時候標題最小 12px、剛好兩個字;同日降到 10px 後兩個字還留 4px,門檻沒跟著動,白卡片的倍率不變)。
// 2026-11-02 多米拿掉結構層時先降到 24(一個字),多米看了 6% 的畫面說只剩一個字沒意義,改成一行至少兩個字;
// 480 寬的卡約在 zoom 0.075 以下變白卡片
export const TITLE_MIN_CARD_W = 36
// 卡片從這個螢幕寬開始,字跟著變窄慢慢淡掉,窄到 TITLE_MIN_CARD_W 剛好淡完(2026-11-02 多米:找路卡片到白卡片
// 要自然過渡)。跟著縮放走、不跟著時間走:地圖拉遠時地名也是這樣淡掉;滾輪一格本來就是 150ms 的平滑縮放,
// 看起來是連續的。停在中間就停在半透明。480 寬的卡約 zoom 0.1 → 0.075
const FADE_FROM_W = 48
// 卡片窄於這個螢幕寬,滑過時浮出完整標題(HoverTitle):卡片裡只剩一兩個字加「…」,認不出是哪張
export const HOVER_TITLE_BELOW_W = 64
// 一行內文在螢幕上矮於這個就連灰線也不畫。11-01 定 4(內文行高 30.6 約 zoom 0.13),剛好跟結構層同一個
// 倍率切換,多米看成「卡片一下子變空白」;2026-11-02 拿掉結構層時降到 2(約 zoom 0.065),
// 灰線跟標題一起畫到很遠,5000 張平移量過不比結構層慢(DECISIONS.md 同日)
export const GREEK_MIN_LINE_PX = 2
// 比這更矮的卡只剩色塊(摺疊卡另走一行標題的畫法)
const PANES_MIN_H = 24

const EMPTY_WRAPS: InlineSpan[][][] = []

// 對照開關:URL 帶 ?lodold=1 整層退回舊的等比縮小畫法。給 scripts/feel-probes/lod-perf.mjs 前後對量,
// 也給多米並排比較;桌面版沒有 query string,永遠是新畫法
export const WAYFINDING_OFF =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('lodold')

// 原文標題列在第幾行:每幀每張卡都要問,掃一次就記住(Card 物件換掉自動失效)
const srcIdxCache = new WeakMap<Card, number>()
function sourceHeadIndexOf(card: Card, lines: ParsedLine[]): number {
  const hit = srcIdxCache.get(card)
  if (hit !== undefined) return hit
  const idx = sourceHeadIndex(lines)
  srcIdxCache.set(card, idx)
  return idx
}

function clipRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
}

// 找路層畫一張卡。呼叫端(CanvasLayer)已經畫好底色與外框;ctx 是螢幕座標(只乘 dpr)。
// (sx, sy, sw, sh) 是卡片的螢幕矩形;headerH 是這張卡 DOM 工具列的設計高度(cardHeaderH);
// sourcePaneH 是原文格高度(metadata 或全域預設);collapsed 的卡只畫一行標題。
// blend:換層淡入淡出期間(canvasLayerDraw)灰線跟著淡(greekAlpha),標題與角標不透明、字級往完整卡片的漸變
// (titleToFull,見 cardCanvasTitle.titleMetricsToward)。
// 回傳標題區的底(螢幕 px,從卡片頂算;沒畫標題是 0):淡入淡出時完整卡片那一份從這裡以下才畫
export type WayfindingBlend = { greekAlpha: number; titleToFull: number }
export function drawCardWayfinding(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  headerH: number,
  sourcePaneH: number,
  dpr: number,
  collapsed: boolean,
  blend: WayfindingBlend | null = null,
): number {
  if (sw <= TITLE_MIN_CARD_W) return 0
  const fade = (sw - TITLE_MIN_CARD_W) / (FADE_FROM_W - TITLE_MIN_CARD_W)
  if (fade >= 1) {
    return drawWayfindingContent(ctx, card, sx, sy, sw, sh, zoom, headerH, sourcePaneH, dpr, collapsed, blend)
  }
  const alpha = ctx.globalAlpha
  ctx.globalAlpha = alpha * fade
  const titleBottom = drawWayfindingContent(ctx, card, sx, sy, sw, sh, zoom, headerH, sourcePaneH, dpr, collapsed, blend)
  ctx.globalAlpha = alpha
  return titleBottom
}

function drawWayfindingContent(
  ctx: CanvasRenderingContext2D,
  card: Card,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  headerH: number,
  sourcePaneH: number,
  dpr: number,
  collapsed: boolean,
  blend: WayfindingBlend | null,
): number {
  if (!card.md) return 0
  const padL = Math.max(6, PADDING_LEFT * zoom)
  if (collapsed) {
    // 摺疊的卡 DOM 標題在工具列那一條、字級固定,不跟著 h1 放大,用最小字級
    const ctm = titleMetrics(TITLE_PX)
    if (sw < TITLE_MIN_CARD_W || sh < TITLE_PX) return 0
    const { text } = wayfindingTitle(card)
    const lines = titleLinesFor(ctx, card, text, sw - padL * 2, 1, ctm.px)
    if (lines.length === 0) return 0
    // 置中:DOM 的摺疊標題在工具列中段、text-align: center,交界處才不會從中間跳到左邊
    let w = 0
    for (const ch of lines[0]) w += titleMeasure(ctx, ch, ctm.px)
    drawTitleLines(ctx, lines, sx + (sw - w) / 2, sy + (sh - ctm.lineH) / 2, dpr, ctm)
    return sh
  }
  if (sw < TITLE_MIN_CARD_W || sh < PANES_MIN_H) return 0

  const layout = cardLayout(card)
  const banded = layout !== 'flat'
  const lines = getParsedLines(card)
  const hasH1 = lines[0]?.kind === 'h1'
  // 拉遠後每張卡就是一整塊底色:標題色帶、原文格紙色、原文標題列都不畫(2026-11-01 多米)。
  // 疊在卡片底色(草稿灰、上色淡染)上會變成好幾種深淺,鳥瞰時一張卡看起來像好幾張;
  // 灰線、標題、角標照畫。格子的位置照算,灰線才落在跟 DOM 一樣的地方

  // 標題(螢幕 px)的行框跟著幾何版位走:交界處跟 DOM 的 h1 落在同一格(lod-seam.mjs 量),拉遠時跟著卡片等比往
  // 左上角收;下限讓縮再遠標題也不貼邊(cardCanvasTitleBlock 照排版倍率算)
  const padTopDesign = banded ? headerH + TITLE_PAD_TOP : headerH + PADDING_TOP
  // 角標(第 2 期):右上「問題集 N/M」或「草稿」、右下「↩ n」,卡片夠大才放;標題讓開右上角那顆
  const withBadges = sw >= BADGE_MIN_W && sh >= BADGE_MIN_H
  const topBadge = withBadges ? topBadgeFor(card) : null
  const topBadgeW = topBadge ? badgeWidth(ctx, topBadge) : 0
  const bottomBadge = withBadges ? backlinkBadgeFor(card) : null
  const drawBottomBadge = () => {
    if (bottomBadge) drawBadge(ctx, bottomBadge, sx + sw - 8, sy + sh - 6 - BADGE_H, dpr)
  }

  // 標題:換層淡入淡出中照現在的倍率排、字級往完整卡片的漸變;平常照排版倍率排好、整塊跟著卡片等比縮放,
  // 縮放停手後重排時舊的淡出、新的淡入(cardCanvasTitleBlock)
  const { text: title, index: titleIdx } = wayfindingTitle(card)
  let block: TitleBlock | null = null
  let prevBlock: TitleBlock | null = null
  let swap = 1
  if (title.length > 0 && sw >= TITLE_MIN_CARD_W) {
    const reserve = topBadge ? topBadgeW + 8 : 0
    const at = (lz: number, toFull: number | null) =>
      layoutTitleBlock(ctx, card, title, lz, zoom, sx, sy, sw, sh, PADDING_LEFT, padTopDesign, reserve, toFull)
    if (blend) {
      block = at(zoom, blend.titleToFull)
    } else {
      const f = titleLayoutFrame()
      block = at(f.zoom, null)
      if (f.swap < 1) {
        prevBlock = at(f.prevZoom, null)
        swap = f.swap
      }
    }
  }
  const blockH = block ? block.bottom : 0
  const titleBlockPx = prevBlock ? prevBlock.bottom + (blockH - prevBlock.bottom) * swap : blockH

  const designW = Math.round(sw / zoom)
  const designH = sh / zoom
  const contentW = designW - PADDING_LEFT - PADDING_RIGHT
  const showBody = STYLES.p.lineHeight * zoom >= GREEK_MIN_LINE_PX && contentW * zoom >= 20
  // 不畫內文就不斷行:layoutCard 第一次要逐字量整張卡,鳥瞰五十張長卡會是幾十萬次 measureText 的一次頓點。
  // 色帶高度那時用「標題一行」近似,兩行標題的卡差 25.6 × zoom,在這個倍率不到 5px
  const wraps = showBody ? layoutCard(ctx, card, contentW) : EMPTY_WRAPS

  // 標題格高:幾何帶高(DOM 的工具列 + 標題格)跟固定字級標題需要的高度取大,內文從它底下開始
  let bandDesignH = 0
  if (banded) {
    const rows = hasH1 ? (showBody ? Math.max(1, wraps[0]?.length ?? 1) : 1) : 0
    const titleH = TITLE_PAD_TOP + rows * STYLES.h1.lineHeight + TITLE_PAD_BOTTOM + TITLE_BORDER
    bandDesignH = Math.max(headerH + titleH, titleBlockPx / zoom)
  }
  if (prevBlock) {
    const a = ctx.globalAlpha
    ctx.globalAlpha = a * (1 - swap)
    drawTitleBlock(ctx, prevBlock, dpr)
    ctx.globalAlpha = a * swap
    if (block) drawTitleBlock(ctx, block, dpr)
    ctx.globalAlpha = a
  } else if (block) {
    drawTitleBlock(ctx, block, dpr)
  }
  if (topBadge) drawBadge(ctx, topBadge, sx + sw - 8, sy + 6, dpr)

  // 內文從哪一行、哪個高度(設計 px)開始
  const notesFrom = block || prevBlock ? titleIdx + 1 : banded && hasH1 ? 1 : 0
  const notesTop = banded ? bandDesignH : Math.max(headerH + PADDING_TOP, titleBlockPx / zoom)
  const bodyH = designH - headerH
  const srcIdx = sourceHeadIndexOf(card, lines)
  const titleBottom = Math.max(titleBlockPx, banded ? bandDesignH * zoom : 0)

  if (!showBody) {
    // 字太小連灰線都省,只剩底色、標題、角標
    drawBottomBadge()
    return titleBottom
  }

  ctx.save()
  if (blend) ctx.globalAlpha *= blend.greekAlpha
  ctx.translate(sx, sy)
  ctx.scale(zoom, zoom)
  // clip 只在內容真的比格子長才開:多數卡高度是貼著內容算的,省一個 clip 就省一次 clip stack 的進出
  const qaIdx = srcIdx < 0 && layout === 'qa' ? qaStartIndex(lines) : -1
  if (qaIdx >= 0) {
    // 問題集卡:開場在第二格、問題在第三格(跟 cardCanvasNote 同一套分格;格子底色與標頭不畫,同原文格)
    const titleH = bandDesignH - headerH
    const paneH = Math.max(0, Math.min(bodyH - titleH - TITLE_BORDER, sourcePaneH))
    const openH = Math.max(0, bodyH - titleH - paneH)
    const open = greekModelFor(ctx, card, lines, wraps, notesFrom, qaIdx, designW)
    if (openH > NOTES_PAD_TOP) {
      ctx.save()
      if (NOTES_PAD_TOP + open.height > openH) clipRect(ctx, 0, notesTop, designW, openH)
      drawGreek(ctx, open, notesTop + NOTES_PAD_TOP)
      ctx.restore()
    }
    const paneTop = notesTop + openH
    const qa = greekModelFor(ctx, card, lines, wraps, qaIdx, lines.length, designW)
    if (qaListTop(paneTop) + qa.height > paneTop + paneH) clipRect(ctx, 0, paneTop, designW, paneH)
    drawGreek(ctx, qa, qaListTop(paneTop))
  } else if (srcIdx < 0) {
    // 一般卡 / 標題帶卡:內文一路到卡底
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, lines.length, designW)
    const top = banded ? notesTop + NOTES_PAD_TOP : notesTop
    if (top + model.height > designH) clipRect(ctx, 0, notesTop, designW, designH - notesTop)
    drawGreek(ctx, model, top)
  } else if (lines[srcIdx].collapsed) {
    // 原文收合:筆記格吃到底(「原文」那條小面板拉遠不畫)
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, srcIdx, designW)
    if (notesTop + NOTES_PAD_TOP + model.height > designH) clipRect(ctx, 0, notesTop, designW, designH - notesTop)
    drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
  } else {
    // 三格:跟 cardCanvasNote.drawCard 同一套分格公式,只是內文換成灰線模型的自然高度
    const model = greekModelFor(ctx, card, lines, wraps, notesFrom, srcIdx, designW)
    const notesNatural = NOTES_PAD_TOP + model.height + NOTES_PAD_BOTTOM
    const titleH = bandDesignH - headerH
    // 第三格照自己的高、第二格吃剩下的(跟 DOM 的 --split-notes-box 同一條,2026-11-01 兩格分開)
    const srcH = Math.max(0, Math.min(bodyH - titleH - TITLE_BORDER, sourcePaneH))
    const notesH = Math.max(0, bodyH - titleH - srcH)
    if (notesH > NOTES_PAD_TOP) {
      if (notesNatural > notesH) {
        ctx.save()
        clipRect(ctx, 0, notesTop, designW, notesH)
        drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
        ctx.restore()
      } else {
        drawGreek(ctx, model, notesTop + NOTES_PAD_TOP)
      }
    }
    const srcTop = notesTop + notesH
    const bodyTop = srcTop + SRC_HEAD_H
    if (srcH - SRC_HEAD_H > SRC_BODY_PAD_TOP) {
      const srcModel = greekModelFor(ctx, card, lines, wraps, srcIdx + 1, lines.length, designW, {
        compactEmpty: true,
      })
      if (SRC_BODY_PAD_TOP + srcModel.height > srcH - SRC_HEAD_H) clipRect(ctx, 0, bodyTop, designW, srcH - SRC_HEAD_H)
      drawGreek(ctx, srcModel, bodyTop + SRC_BODY_PAD_TOP)
    }
  }
  ctx.restore()
  drawBottomBadge()
  return titleBottom
}
