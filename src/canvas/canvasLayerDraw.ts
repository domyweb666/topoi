// CanvasLayer 每一幀畫什麼(2026-11-02 從 CanvasLayer.tsx 拆出來):卡片底色與外框、找路卡片或完整卡片的內容
// (換層時兩種淡入淡出)、草稿虛線框、選取框、拉線落點框。元件那邊只管 rAF 排程與 store 訂閱;這裡的 store 都從
// getState 即時拿,不訂閱
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { useEditingStore } from '../store/editingStore'
import type { Card } from '../store/cardStore'
import { useLinkDraft } from '../link/linkDraft'
import { extractCardTags } from '../card/tags'
import { firstLineTitle } from '../card/firstLineTitle'
import { cardBgFill } from '../card/cardColors'
import { pal, selectColor } from './canvasPalette'
import { noteStatus } from '../card/noteStatus'
import { drawCard } from './cardCanvasNote'
import { WAYFINDING_OFF, drawCardWayfinding } from './cardCanvasWayfinding'
import { stepTitleLayout } from './cardCanvasTitleBlock'
import { cardHeaderH } from './cardHeaderH'
import { noteCanvasDrawMs } from './canvasDrawStats'
import { highTierAt, tierFadeProgress } from './foveaIds'
import { drawLinks } from './linkCanvas'

export type CanvasLayerFrame = {
  allIds: string[]
  domIds: Set<string>
  size: { w: number; h: number }
  tagFilter: string | null
}

// 回傳下一幀要隔幾 ms 再畫(鏡頭沒動也要畫):換層淡入淡出、標題重排的淡入淡出是 0;縮放剛停手、標題還照
// 舊倍率排著,等停手夠久才重排;Infinity = 不用
export function drawCanvasLayer(canvas: HTMLCanvasElement, { allIds, domIds, size, tagFilter }: CanvasLayerFrame): number {
  if (size.w === 0) return Infinity
  const ctx = canvas.getContext('2d')
  if (!ctx) return Infinity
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
  // 找路層(2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期):zoom 跌破完整卡片的門檻後整層 canvas
  // 改畫標題 + 灰線內文(cardCanvasWayfinding)。完整卡片的 canvas 畫法(cardCanvasNote)服務 DOM 層裡還沒 mount
  // 的卡(G1):它們下一幀就會變成 DOM,canvas 這一幀要長得跟 DOM 一樣。?lodold=1 整層退回舊畫法(量測與對照用)。
  // 換層淡入淡出(foveaIds.TIER_FADE_MS):wayW 是找路卡片樣子的比重,1 = 全是找路卡片、0 = 全是完整卡片
  const high = WAYFINDING_OFF || highTierAt(camZoom)
  const fadeP = WAYFINDING_OFF ? 1 : tierFadeProgress(drawStart)
  const fading = fadeP < 1
  const wayW = high ? 1 - fadeP : fadeP
  // 找路卡片的標題縮放中不重排(cardCanvasTitleBlock):每幀推進一次。這幀不是穩定的找路層(DOM 層、換層淡入淡出中)
  // 就照現在的倍率排,不凍結
  const titleWait = stepTitleLayout(camZoom, drawStart, wayW < 1)
  // 0.2 那條硬邊界只留給舊畫法:沒有找路卡片要畫、zoom 又低於它,就只畫色塊
  const tierIsContent = wayW > 0 || camZoom >= 0.2
  // DOM 蓋在上面的卡 canvas 不畫。DOM 層還沒好(找路層、拉近淡入中)時只有編輯中那張有 DOM:直接用這個判斷,
  // 不等 React 把 domIds 更新完,拉遠換層那一幀 DOM 拿掉了 canvas 才不會空一幀
  const domReady = high && !fading
  const editingId = useEditingStore.getState().editingCardId
  const hasDom = (id: string): boolean => (domReady ? domIds.has(id) : id === editingId)
  // 找路層與拉近淡入期間,連線由 canvas 畫、先於卡片(DOM 世界裡 SVG 連線也墊在卡片底下);DOM 層由 LinkRenderer 掛 SVG
  if (!domReady) drawLinks(ctx, allIds, cam, sizeW, sizeH, fading ? 1 - wayW : 0)
  // 原文格的預設高度(沒自己調過的卡用這個),三格版位要算筆記格跟原文格怎麼分
  const sourcePaneH = useUiStore.getState().sourcePaneH
  // 草稿卡的螢幕矩形(x, y, w, h 攤平),迴圈結束後統一補虛線框
  const draftRects: number[] = []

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
    if (hasDom(id)) continue

    const card = cards.get(id)
    const dimmed =
      tagFilter !== null && card !== undefined && !extractCardTags(card).includes(tagFilter)
    const baseAlpha = dimmed ? 0.18 : 1
    if (dimmed) ctx.globalAlpha = baseAlpha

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

    if (!tierIsContent || !card) {
      if (dimmed) ctx.globalAlpha = 1
      continue
    }
    const collapsed = p.collapsed === true
    const paneH = typeof card.metadata.sourcePaneH === 'number' ? card.metadata.sourcePaneH : sourcePaneH
    if (wayW <= 0) {
      drawFullLook(ctx, card, collapsed, sx, sy, sw, sh, camZoom, paneH)
    } else if (wayW >= 1 || collapsed) {
      // 摺疊卡只有一行標題,兩份疊著淡會有疊影:淡入淡出期間照找路卡片畫
      drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH, dpr, collapsed)
    } else {
      // 淡入淡出:標題只畫找路卡片那一份、不透明,字級從一層漸變到另一層;只有內文淡入淡出(灰線 ↔ 小字)。
      // 兩份標題疊著淡會有疊影:字級差零點幾 px(找路卡片取整數),一行十幾個字越往右錯越開
      const blend = { greekAlpha: wayW, titleToFull: 1 - wayW }
      const titleBottom = drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH, dpr, false, blend)
      ctx.save()
      ctx.globalAlpha = baseAlpha * (1 - wayW)
      ctx.beginPath()
      ctx.rect(sx, sy + titleBottom, sw, sh - titleBottom)
      ctx.clip()
      drawFullLook(ctx, card, false, sx, sy, sw, sh, camZoom, paneH)
      ctx.restore()
    }
    ctx.globalAlpha = 1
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
      if (hasDom(id)) return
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
  if (hoverId && !hasDom(hoverId)) {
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

  noteCanvasDrawMs(performance.now() - drawStart)
  return fading ? 0 : wayW > 0 ? titleWait : Infinity
}

// 完整卡片的 canvas 畫法:DOM 層裡還沒 mount 的卡、換層淡入淡出期間用,長得跟 DOM 一樣
function drawFullLook(
  ctx: CanvasRenderingContext2D,
  card: Card,
  collapsed: boolean,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  paneH: number,
): void {
  if (!collapsed) {
    drawCard(ctx, card, sx, sy, sw, sh, zoom, cardHeaderH(card), paneH)
    return
  }
  // 摺疊卡只畫首行標題,不走 markdown(42px 的矮框塞內文會擠成一團,DOM CardView 摺疊時也只露標題)
  const fontPx = Math.max(8, Math.min(14, 14 * zoom))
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
}
