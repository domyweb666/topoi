// CanvasLayer 每一幀畫什麼(2026-11-02 從 CanvasLayer.tsx 拆出來):卡片底色與外框、找路層或舊畫法的內容、
// 草稿虛線框、選取框、拉線落點框、結構層地標。元件那邊只管 rAF 排程與 store 訂閱;這裡的 store 都從
// getState 即時拿,不訂閱
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkStore } from '../link/linkStore'
import { extractCardTags } from '../card/tags'
import { firstLineTitle } from '../card/firstLineTitle'
import { cardBgFill } from '../card/cardColors'
import { pal, selectColor } from './canvasPalette'
import { noteStatus } from '../card/noteStatus'
import { drawCard } from './cardCanvasNote'
import { TITLE_MIN_CARD_W, WAYFINDING_OFF, drawCardWayfinding } from './cardCanvasWayfinding'
import {
  NEIGHBOR_RANK,
  drawLandmarks,
  focusNeighbors,
  landmarkLabel,
  landmarkOrder,
  landmarkRank,
  pickLandmarks,
  type LandmarkCandidate,
} from './landmarks'
import { useHoverTitle } from './hoverTitleStore'
import { cardHeaderH } from './cardHeaderH'
import { noteCanvasDrawMs } from './canvasDrawStats'
import { highTierAt } from './foveaIds'
import { drawLinks } from './linkCanvas'

export type CanvasLayerFrame = {
  allIds: string[]
  domIds: Set<string>
  size: { w: number; h: number }
  tagFilter: string | null
}

export function drawCanvasLayer(canvas: HTMLCanvasElement, { allIds, domIds, size, tagFilter }: CanvasLayerFrame): void {
  if (size.w === 0) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const drawStart = performance.now()

  // store 從 getState 即時拿,不訂閱
  const placements = useCardStore.getState().placements
  const cards = useCardStore.getState().cards
  const cam = useCameraStore.getState()

  const dpr = window.devicePixelRatio || 1
  const targetW = Math.ceil(size.w * dpr)
  const targetH = Math.ceil(size.h * dpr)
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, size.w, size.h)

  ctx.strokeStyle = pal().cardStroke
  ctx.lineWidth = 1

  // 把 cam / size 解到區域變數,迴圈內每次 cam.zoom 是物件存取(便宜但成噸量級會累)
  const camZoom = cam.zoom
  const camX = cam.x
  const camY = cam.y
  const sizeW = size.w
  const sizeH = size.h
  // 找路層(2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期):zoom 跌破 DOM 門檻後整層 canvas
  // 改畫固定 12px 標題 + 灰線內文(cardCanvasWayfinding),各部件自己看「螢幕上夠不夠大」,
  // 0.2 那條硬邊界只留給舊畫法。舊畫法仍服務 DOM 層裡還沒 mount 的卡(G1):它們下一幀就會變成
  // DOM,canvas 這一幀要長得跟 DOM 一樣。?lodold=1 整層退回舊畫法(量測與對照用)
  const wayfinding = !WAYFINDING_OFF && !highTierAt(camZoom)
  const tierIsContent = wayfinding || camZoom >= 0.2
  // 找路層的連線在這裡畫、先於卡片(DOM 世界裡 SVG 連線也墊在卡片底下);DOM 層由 LinkRenderer 掛 SVG
  if (wayfinding) drawLinks(ctx, allIds, cam, sizeW, sizeH)
  // 原文格的預設高度(沒自己調過的卡用這個),三格版位要算筆記格跟原文格怎麼分
  const sourcePaneH = useUiStore.getState().sourcePaneH
  // 草稿卡的螢幕矩形(x, y, w, h 攤平),迴圈結束後統一補虛線框
  const draftRects: number[] = []
  // 結構層地標(第 4 期):自己窄到不畫標題的卡,迴圈後照連入數挑、擠得下的都掛標題
  const rank = wayfinding ? landmarkRank(useLinkStore.getState().inboundCountByCardId) : null
  const landmarkCands: LandmarkCandidate[] = []
  // 懸停或選取的卡,它的鄰居地標排第一、框成強調色(2026-11-02)
  const focus = useSelectionStore.getState().selectedIds
  const hoverTitleId = useHoverTitle.getState().id
  const neighbors =
    rank !== null && (focus.size > 0 || hoverTitleId !== null)
      ? focusNeighbors(
          hoverTitleId !== null ? [...focus, hoverTitleId] : focus,
          useLinkStore.getState().linkIdsByNodeId,
          useLinkStore.getState().links,
        )
      : null

  const n = allIds.length
  for (let i = 0; i < n; i++) {
    const id = allIds[i]
    const p = placements.get(id)
    if (!p) continue
    // 摺疊卡的視覺高度是 42px(對齊 CardView 的 COLLAPSED_HEIGHT),不是 placement.height
    // 之前直接 skip 會導致 medium/low tier 看不到摺疊卡 — 2026-05-11 修
    const sw = p.width * camZoom
    const sh = (p.collapsed ? 42 : p.height) * camZoom
    const sx = p.x * camZoom + camX
    const sy = p.y * camZoom + camY
    if (sx + sw < 0 || sy + sh < 0 || sx > sizeW || sy > sizeH) continue

    // 這卡有 DOM 蓋上去 → CanvasLayer 完全不畫(連白底邊框都不畫)
    // 之前畫白底 → pan 時 canvas rAF 比 DOM CSS transform 慢 1 幀 → 看到白底殘影。
    // DOM 卡本身有 background:#fff + border,canvas 不畫不影響視覺
    if (domIds.has(id)) continue

    const card = cards.get(id)
    const dimmed =
      tagFilter !== null && card !== undefined && !extractCardTags(card).includes(tagFilter)
    if (dimmed) ctx.globalAlpha = 0.18
    if (rank !== null && !dimmed && sw < TITLE_MIN_CARD_W) {
      const order = neighbors?.has(id) ? NEIGHBOR_RANK : landmarkOrder(rank, id)
      landmarkCands.push({ id, rank: order, cx: sx + sw / 2, cy: sy + sh / 2, top: sy, bottom: sy + sh })
    }

    // 卡片底色跟著 metadata.color 走(對齊 DOM 卡的淡染),拉遠到 canvas 層也看得到顏色。
    // 草稿卡(筆記三區沒填滿)紙色灰一點,虛線框留到迴圈後補畫(內容會蓋掉邊線);
    // 鳥瞰時草稿是空心框、完成的是實心塊,一眼看出哪裡做完了
    const status = card !== undefined ? noteStatus(card.md) : null
    const isDraft = status === 'draft'
    ctx.fillStyle =
      isDraft && !card?.metadata.color ? pal().draftPaper : cardBgFill(card?.metadata.color)
    ctx.fillRect(sx, sy, sw, sh)
    if (sw > 3 && sh > 3) {
      if (isDraft) draftRects.push(sx, sy, sw, sh)
      else ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)
    }

    // tier 策略:
    // 1. zoom < 0.2 → 純白塊(LOW),省 CPU 不畫文字
    // 2. 這卡走 DOM → 上面已經 continue,canvas 完全不畫
    // 3. 其餘(0.2 以上、沒 DOM 的卡:中景全部、近景排隊中的)→ markdown render
    if (!tierIsContent) {
      if (dimmed) ctx.globalAlpha = 1
      continue
    }

    // 摺疊卡專屬畫法:只畫首行標題,不走 markdown(42px 的矮框塞內文會擠成一團,
    // DOM CardView 摺疊時也只露標題)
    if (p.collapsed && card) {
      if (wayfinding) {
        drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), sourcePaneH, dpr, true)
        if (dimmed) ctx.globalAlpha = 1
        continue
      }
      const fontPx = Math.max(8, Math.min(14, 14 * camZoom))
      ctx.fillStyle = pal().text
      ctx.font = `${fontPx}px ui-sans-serif, system-ui, -apple-system, sans-serif`
      ctx.textBaseline = 'middle'
      const title = firstLineTitle(card.md) || '(空白卡片)'
      // 用 ctx.save/restore 包 clip,避免標題溢出卡片邊界
      ctx.save()
      ctx.beginPath()
      ctx.rect(sx + 4, sy, sw - 8, sh)
      ctx.clip()
      ctx.fillText(title, sx + 8, sy + sh / 2)
      ctx.restore()
      if (dimmed) ctx.globalAlpha = 1
      continue
    }

    if (card) {
      const paneH = typeof card.metadata.sourcePaneH === 'number' ? card.metadata.sourcePaneH : sourcePaneH
      if (wayfinding) drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH, dpr, false)
      else drawCard(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH)
    }

    if (dimmed) ctx.globalAlpha = 1
  }

  // 草稿卡的虛線框(在內容之後畫,才不會被內容蓋掉;對齊 DOM 卡的 dashed border)
  if (draftRects.length > 0) {
    ctx.globalAlpha = 1
    ctx.strokeStyle = pal().draftBorder
    ctx.setLineDash([4, 3])
    for (let k = 0; k < draftRects.length; k += 4) {
      ctx.strokeRect(
        draftRects[k] + 0.5,
        draftRects[k + 1] + 0.5,
        draftRects[k + 2] - 1,
        draftRects[k + 3] - 1,
      )
    }
    ctx.setLineDash([])
    ctx.strokeStyle = pal().cardStroke
  }

  // 第二輪:替 Canvas tier 的選取卡片畫綠色邊框(DOM tier 由 CardView CSS 處理)
  const selectedIds = useSelectionStore.getState().selectedIds
  if (selectedIds.size > 0) {
    ctx.globalAlpha = 1
    ctx.strokeStyle = selectColor()
    ctx.lineWidth = 2
    selectedIds.forEach((id) => {
      if (domIds.has(id)) return
      const p = placements.get(id)
      if (!p) return
      const sw = p.width * camZoom
      const sh = (p.collapsed ? 42 : p.height) * camZoom
      const sx = p.x * camZoom + camX
      const sy = p.y * camZoom + camY
      if (sx + sw < 0 || sy + sh < 0 || sx > sizeW || sy > sizeH) return
      ctx.strokeRect(sx - 1.5, sy - 1.5, sw + 3, sh + 3)
    })
    ctx.strokeStyle = pal().cardStroke
    ctx.lineWidth = 1
  }

  // 拉線中游標貼近的找路層卡:畫「放開就連到我」的框(DOM 卡由 CardView 的 outline 畫,對齊它的 3px 外推)
  const draft = useLinkDraft.getState()
  const hoverId = draft.fromId !== null && draft.hoverTargetKind === 'card' ? draft.hoverTargetId : null
  if (hoverId && !domIds.has(hoverId)) {
    const p = placements.get(hoverId)
    if (p) {
      ctx.globalAlpha = 1
      ctx.strokeStyle = selectColor()
      ctx.lineWidth = 3
      const sh = (p.collapsed ? 42 : p.height) * camZoom
      ctx.strokeRect(p.x * camZoom + camX - 3, p.y * camZoom + camY - 3, p.width * camZoom + 6, sh + 6)
      ctx.strokeStyle = pal().cardStroke
      ctx.lineWidth = 1
    }
  }

  // 地標疊在最上面,選取框、落點框都不該壓到字
  if (landmarkCands.length > 0) {
    drawLandmarks(
      ctx,
      pickLandmarks(landmarkCands, (id) => landmarkLabel(ctx, cards.get(id))),
      dpr,
      neighbors ? { ids: neighbors, color: selectColor() } : undefined,
    )
  }

  noteCanvasDrawMs(performance.now() - drawStart)
}
