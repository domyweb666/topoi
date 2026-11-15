// 聚光燈提示的幾何:洞的路徑、說明卡放哪。純函式,不碰 DOM,方便測。

export type Box = { x: number; y: number; w: number; h: number }

// 說明卡與洞的間距、說明卡離視窗邊的最小距離
export const CARD_GAP = 12
export const EDGE_MARGIN = 16

export function holeBox(target: Box, padding: number): Box {
  return {
    x: Math.round(target.x - padding),
    y: Math.round(target.y - padding),
    w: Math.round(target.w + padding * 2),
    h: Math.round(target.h + padding * 2),
  }
}

// 整個視窗減掉一個圓角矩形的洞,給 clip-path: path(evenodd, …) 用。
// 不用「超大 box-shadow」當黑幕:那會讓合成層大到上萬像素,平移時很吃記憶體
export function scrimPath(vw: number, vh: number, hole: Box, radius: number): string {
  const { x, y, w, h } = hole
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
  const outer = `M0 0H${vw}V${vh}H0Z`
  const inner =
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}` +
    `V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  return outer + inner
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

// 說明卡的左上角。先試洞的下方,放不下試上方,再試右、左;卡片不蓋住洞。
// 四邊都放不下(視窗很小)就放下方並夾在視窗內,這時候可能蓋到洞,但至少整張卡看得到
export function placeCard(hole: Box, cardW: number, cardH: number, vw: number, vh: number): { x: number; y: number } {
  const cx = hole.x + hole.w / 2
  const cy = hole.y + hole.h / 2
  const xCentered = clamp(cx - cardW / 2, EDGE_MARGIN, vw - cardW - EDGE_MARGIN)
  const yCentered = clamp(cy - cardH / 2, EDGE_MARGIN, vh - cardH - EDGE_MARGIN)

  const below = hole.y + hole.h + CARD_GAP
  if (below + cardH <= vh - EDGE_MARGIN) return { x: Math.round(xCentered), y: Math.round(below) }

  const above = hole.y - CARD_GAP - cardH
  if (above >= EDGE_MARGIN) return { x: Math.round(xCentered), y: Math.round(above) }

  const right = hole.x + hole.w + CARD_GAP
  if (right + cardW <= vw - EDGE_MARGIN) return { x: Math.round(right), y: Math.round(yCentered) }

  const left = hole.x - CARD_GAP - cardW
  if (left >= EDGE_MARGIN) return { x: Math.round(left), y: Math.round(yCentered) }

  return { x: Math.round(xCentered), y: Math.round(clamp(below, EDGE_MARGIN, vh - cardH - EDGE_MARGIN)) }
}

export function outsideViewport(b: Box, vw: number, vh: number): boolean {
  return b.w <= 0 || b.h <= 0 || b.x + b.w <= 0 || b.y + b.h <= 0 || b.x >= vw || b.y >= vh
}
