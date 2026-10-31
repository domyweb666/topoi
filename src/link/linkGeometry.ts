import type { CardPlacement } from '../store/cardStore'
import type { LinkEndKind } from './linkStore'

// 連線的幾何(2026-11-01 從 LinkRenderer 抽出來):端點鎖在哪一邊、貝茲控制點怎麼算。
// 近景 SVG(LinkRenderer)跟找路層 canvas(canvas/linkCanvas)畫同一條線,算法只能有一份,
// 不然拉遠拉近線會跳。

// 摺疊時實際 DOM 高度(對齊 CardView 的 COLLAPSED_HEIGHT):連線端點要追視覺方塊,
// 不是 placement.height(展開時的全高)
export const COLLAPSED_VISIBLE_H = 42

// 節點(卡片或 section)在白板上的視覺矩形。height 已折算摺疊高度
export type NodeBox = { x: number; y: number; width: number; height: number }
export type SectionBoxes = Map<string, { x: number; y: number; width: number; height: number }>

export function visibleH(p: CardPlacement): number {
  return p.collapsed ? COLLAPSED_VISIBLE_H : p.height
}

// 依端點 kind 解析出視覺矩形。找不到(節點已刪 / 尚未載入)回傳 null
export function resolveNodeBox(
  id: string,
  kind: LinkEndKind,
  placements: Map<string, CardPlacement>,
  sections: SectionBoxes,
): NodeBox | null {
  if (kind === 'section') {
    const s = sections.get(id)
    return s ? { x: s.x, y: s.y, width: s.width, height: s.height } : null
  }
  const p = placements.get(id)
  return p ? { x: p.x, y: p.y, width: p.width, height: visibleH(p) } : null
}

// 端點固定鎖在矩形的 N/S/E/W 四個正中點,看 from→to 相對位置決定挑哪一面:
// |dx| > |dy| → 走左右(E/W);否則走上下(N/S)。箭頭三角形整段在端點之前、端點就是箭尖,
// 所以線直接收到邊上,不外推
export function rectBoundary(box: NodeBox, towardX: number, towardY: number): { x: number; y: number } {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const dx = towardX - cx
  const dy = towardY - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) return { x: box.x + box.width, y: cy } // E
    return { x: box.x, y: cy } // W
  }
  if (dy >= 0) return { x: cx, y: box.y + box.height } // S
  return { x: cx, y: box.y } // N
}

// 立方貝茲:起點、兩個控制點、終點
export type Bezier = {
  x1: number
  y1: number
  c1x: number
  c1y: number
  c2x: number
  c2y: number
  x2: number
  y2: number
}

// 主軸是水平就用水平切線,偏垂直就改用垂直切線。
// 控制點偏移 = max(|主軸距離| × 0.5, 40),避免兩卡距離很近時控制點塌陷成直線
export function bezierBetween(x1: number, y1: number, x2: number, y2: number): Bezier {
  const dx = x2 - x1
  const dy = y2 - y1
  if (Math.abs(dx) >= Math.abs(dy)) {
    const off = Math.sign(dx || 1) * Math.max(Math.abs(dx) * 0.5, 40)
    return { x1, y1, c1x: x1 + off, c1y: y1, c2x: x2 - off, c2y: y2, x2, y2 }
  }
  const off = Math.sign(dy || 1) * Math.max(Math.abs(dy) * 0.5, 40)
  return { x1, y1, c1x: x1, c1y: y1 + off, c2x: x2, c2y: y2 - off, x2, y2 }
}

export function bezierD(b: Bezier): string {
  return `M ${b.x1},${b.y1} C ${b.c1x},${b.c1y} ${b.c2x},${b.c2y} ${b.x2},${b.y2}`
}

// SVG path d 字串(拉線中的草稿線用:起點是卡邊、終點是游標)
export function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  return bezierD(bezierBetween(x1, y1, x2, y2))
}

// 兩個節點之間的整條線:從來源邊緣朝目標中心出發,收在目標邊緣朝來源中心那一側
export function linkCurve(from: NodeBox, to: NodeBox): Bezier {
  const fromCx = from.x + from.width / 2
  const fromCy = from.y + from.height / 2
  const toCx = to.x + to.width / 2
  const toCy = to.y + to.height / 2
  const s = rectBoundary(from, toCx, toCy)
  const e = rectBoundary(to, fromCx, fromCy)
  return bezierBetween(s.x, s.y, e.x, e.y)
}
