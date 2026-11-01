// 找路層的連線(2026-11-01,docs/lod-redesign-2026-11-01.md 第 2 期)。
//
// DOM 門檻以下,LinkRenderer 不再掛 SVG:五千張卡拉到鳥瞰時幾千條 `<g>` 每幀重算 bezier 再讓 React
// reconcile,是 5000 張目標上最先炸的地方。這裡把同一批線(視口內卡片碰到的 ∪ 所有 section 的)
// 用 canvas 一次 stroke 畫完;幾何跟 SVG 共用 link/linkGeometry,拉近拉遠線不會跳。
// 不給點擊、不給 hover:要操作一條線就拉近(SVG 層有命中區與右鍵選單)。
import type { Camera } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSectionStore } from '../section/sectionStore'
import type { Bezier } from '../link/linkGeometry'
import { useLinkSelection } from '../link/linkSelection'
import { useLinkStore } from '../link/linkStore'
import { useSelectionStore } from '../store/selectionStore'
import { linkCurveFrame, type LinkCurve } from './linkCurveCache'
import { isInsideOneGroup } from './cardGroupCache'
import { STRUCTURE_BELOW_ZOOM } from './landmarks'
import { useHoverTitle } from './hoverTitleStore'

// 跟 LinkRenderer 同一組色與粗細(SVG 的粗細是世界單位、跟著 zoom 縮,這裡照樣乘 zoom,但給下限,
// 鳥瞰時還看得到一根髮絲)
const LINK_COLOR = '#8e8e93'
const ACCENT_COLOR = '#8b5a71'
// 結構層(第 4 期,多米選淡藕荷):剩下的都是跨群組的線,整批用主色降透明度,跟灰色的近景線分得出來
const STRUCTURE_COLOR = 'rgba(139, 90, 113, 0.5)'
const NORMAL_W = 1.6
const ACCENT_W = 2.6
const MIN_W = 0.6
// 聚焦模式(有卡在編輯)其餘的線淡成這個 alpha,對齊 LinkRenderer
const DIM_ALPHA = 0.12
// 箭頭:SVG marker 6 × strokeWidth 1.6 = 9.6 世界單位。螢幕上小於 3px 就不畫
const ARROW_WORLD = 9.6
const ARROW_MIN_PX = 3
// 再遠就用直線:幾千條髮絲級的貝茲曲線,直線 stroke 便宜一截,形狀差異在那個倍率看不出來
const STRAIGHT_BELOW_ZOOM = 0.12
// 視口外擴這麼多螢幕 px 內的線才畫(曲線在控制點的凸包內,看四個點的範圍就夠)
const CULL_MARGIN = 24

type Arrow = { x: number; y: number; angle: number }

function addCurve(ctx: CanvasRenderingContext2D, b: Bezier, zoom: number, camX: number, camY: number, straight: boolean): void {
  ctx.moveTo(b.x1 * zoom + camX, b.y1 * zoom + camY)
  if (straight) ctx.lineTo(b.x2 * zoom + camX, b.y2 * zoom + camY)
  else {
    ctx.bezierCurveTo(
      b.c1x * zoom + camX, b.c1y * zoom + camY,
      b.c2x * zoom + camX, b.c2y * zoom + camY,
      b.x2 * zoom + camX, b.y2 * zoom + camY,
    )
  }
}

function drawArrows(ctx: CanvasRenderingContext2D, arrows: Arrow[], size: number, color: string): void {
  if (arrows.length === 0) return
  ctx.fillStyle = color
  ctx.beginPath()
  const half = size * 0.5
  for (const a of arrows) {
    const cos = Math.cos(a.angle)
    const sin = Math.sin(a.angle)
    // 箭尖在端點,底邊往後退 size
    const bx = a.x - cos * size
    const by = a.y - sin * size
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(bx - sin * half, by + cos * half)
    ctx.lineTo(bx + sin * half, by - cos * half)
    ctx.closePath()
  }
  ctx.fill()
}

// 畫視口相關的連線,回傳畫了幾條(HUD / 探針用)。ctx 是螢幕座標(只乘 dpr);
// 呼叫端(CanvasLayer)在畫卡片之前呼叫,線在卡片底下
export function drawLinks(
  ctx: CanvasRenderingContext2D,
  visibleIds: string[],
  cam: Camera,
  sizeW: number,
  sizeH: number,
): number {
  const { links, linkIdsByNodeId } = useLinkStore.getState()
  if (links.size === 0) return 0
  const placements = useCardStore.getState().placements
  const sections = useSectionStore.getState().sections
  const selectedLinkId = useLinkSelection.getState().selectedLinkId
  const editingId = useEditingStore.getState().editingCardId
  const focusIds = editingId ? linkIdsByNodeId.get(editingId) ?? null : null
  const { zoom, x: camX, y: camY } = cam
  // 結構層:群組內部的線不畫(位置已經說明它們相關),只留跨群組的;選取中或懸停的卡例外,
  // 它的線全部畫出來而且強調(focus + context)
  const structure = zoom < STRUCTURE_BELOW_ZOOM
  // 每幀幾千條線都會走到這裡:沒有群組、沒有焦點時整段判斷都省掉(交錯 A/B 量到每條線多查兩次 Set 就是每幀 0.4ms)
  const groupFilter = structure && sections.size > 0
  const selectedIds = useSelectionStore.getState().selectedIds
  const hoverId = useHoverTitle.getState().id
  const anyFocus = structure && (hoverId !== null || selectedIds.size > 0)
  const straight = zoom < STRAIGHT_BELOW_ZOOM
  const arrowPx = ARROW_WORLD * zoom
  const wantArrows = arrowPx >= ARROW_MIN_PX
  const minX = -CULL_MARGIN
  const minY = -CULL_MARGIN
  const maxX = sizeW + CULL_MARGIN
  const maxY = sizeH + CULL_MARGIN

  const normalArrows: Arrow[] = []
  const accentArrows: Arrow[] = []
  // 強調的線(選中的、聚焦卡連出去的)另外收,最後用藕荷色再 stroke 一次
  const accent: LinkCurve[] = []
  let drawn = 0
  // 世界座標的曲線、外框、箭頭角度都從快取拿,平移縮放時不重算;同一條線這幀第二次走到會回 null(linkCurveCache)
  const hitOf = linkCurveFrame(links, placements, sections)

  ctx.save()
  ctx.beginPath()
  const visit = (nodeId: string) => {
    const ids = linkIdsByNodeId.get(nodeId)
    if (!ids) return
    ids.forEach((linkId) => {
      const hit = hitOf(linkId)
      if (!hit) return
      const c = hit.curve
      // 四個點的螢幕範圍完全在視口外就跳過
      if (c.maxX * zoom + camX < minX || c.minX * zoom + camX > maxX) return
      if (c.maxY * zoom + camY < minY || c.minY * zoom + camY > maxY) return
      let focused = false
      if (anyFocus || groupFilter) {
        const { fromId, toId } = hit.link
        focused =
          anyFocus && (fromId === hoverId || toId === hoverId || selectedIds.has(fromId) || selectedIds.has(toId))
        if (groupFilter && !focused && isInsideOneGroup(fromId, toId, placements, sections)) return
      }
      drawn++
      const isAccent =
        focused ||
        linkId === selectedLinkId ||
        (focusIds !== null && focusIds.has(linkId) && hit.link.fromId === editingId)
      if (isAccent) {
        accent.push(c)
        return
      }
      addCurve(ctx, c.b, zoom, camX, camY, straight)
      if (wantArrows) normalArrows.push({ x: c.b.x2 * zoom + camX, y: c.b.y2 * zoom + camY, angle: c.angle })
    })
  }
  for (let i = 0; i < visibleIds.length; i++) visit(visibleIds[i])
  sections.forEach((s) => visit(s.id))

  // 聚焦模式:沒被強調的線整批淡掉(對齊 LinkRenderer 的 0.12)
  if (focusIds !== null) ctx.globalAlpha *= DIM_ALPHA
  ctx.strokeStyle = structure ? STRUCTURE_COLOR : LINK_COLOR
  ctx.lineWidth = Math.max(MIN_W, NORMAL_W * zoom)
  ctx.lineCap = 'round'
  ctx.stroke()
  if (wantArrows) drawArrows(ctx, normalArrows, arrowPx, LINK_COLOR)
  ctx.restore()

  if (accent.length > 0) {
    ctx.save()
    ctx.beginPath()
    for (const c of accent) {
      addCurve(ctx, c.b, zoom, camX, camY, straight)
      if (wantArrows) accentArrows.push({ x: c.b.x2 * zoom + camX, y: c.b.y2 * zoom + camY, angle: c.angle })
    }
    ctx.strokeStyle = ACCENT_COLOR
    ctx.lineWidth = Math.max(1.2, ACCENT_W * zoom)
    ctx.lineCap = 'round'
    ctx.stroke()
    if (wantArrows) drawArrows(ctx, accentArrows, arrowPx, ACCENT_COLOR)
    ctx.restore()
  }
  return drawn
}
