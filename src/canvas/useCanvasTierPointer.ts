import { useEffect, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { queryBounds } from '../store/spatialIndex'
import { pushHistory } from '../history/historyStore'
import { roundPlacements } from '../card/roundPlacements'
import { screenToWorld } from './Viewport'
import { startEdgeAutoPan, type EdgeAutoPan } from './edgeAutoPan'
import { useSectionStore } from '../section/sectionStore'
import { sectionAtPoint, useDropTarget } from '../section/dropTargetStore'
import { jumpToCard } from '../app/canvasNav'
import { HOVER_TITLE_BELOW_W, WAYFINDING_OFF } from './cardCanvasWayfinding'
import { useHoverTitle } from './hoverTitleStore'

// 同一張找路層的卡兩次按下相隔這麼久以內算雙擊
const DOUBLE_CLICK_MS = 400

// 遠景(Canvas tier)互動層。
//
// 問題:zoom 夠小的卡片沒有 DOM(computeFoveaIds 把它們降級成 canvas 色塊),
// 拖曳 / 拉線 handle 都綁在 DOM CardView 上 → 遠景完全不能動、不能連(多米 2026-07-21)。
//
// 解法:在 container 掛一個「capture 階段」pointerdown,搶在 useBoxSelect 之前判斷。
// - 壓在 DOM 卡 / section / link 上 → 放行,近景照舊由 DOM 元件自己處理
// - rbush 命中遠景卡 → 平移拖曳 = 移動卡片;Alt + 拖曳 = 拉線(複用 linkDraft)
// - 沒命中任何卡 → 放行給框選
//
// 為什麼用 capture:React 的 onPointerDown 在 root 冒泡階段觸發;container 上的
// capture listener 會更早跑,命中遠景卡時 stopPropagation 就能擋掉 box-select,
// 沒命中就不擋,框選 / 平移完全不受影響。
const DRAG_THRESHOLD = 4

type DragState = {
  pointerId: number
  startClientX: number
  startClientY: number
  pendingX: number
  pendingY: number
  moved: boolean
  ids: string[]
  hitId: string
  // 被抓那張卡的起點與尺寸:算「放開會進哪個群組」(C3)
  hitBox: { x: number; y: number; width: number; height: number }
  startPositions: { id: string; x: number; y: number }[]
  // 目前已套到整組身上的位移(從起點算),每幀只補差額
  appliedDx: number
  appliedDy: number
  // 邊緣自動平移累積推了幾個螢幕 px(B2),卡片要跟著補
  panDx: number
  panDy: number
  autoPan: EdgeAutoPan | null
  rafId: number | null
}

// 世界座標點命中哪張卡:rbush 零尺寸 box 查包含此點的卡,多張重疊挑 z-order 最高的
function hitCardAtPoint(wx: number, wy: number): string | null {
  const hits = queryBounds({ minX: wx, minY: wy, maxX: wx, maxY: wy })
  if (hits.length === 0) return null
  if (hits.length === 1) return hits[0]
  const order = useCardZOrderStore.getState().order
  let best = hits[0]
  let bestZ = order.get(best) ?? 0
  for (const id of hits) {
    const z = order.get(id) ?? 0
    if (z > bestZ) {
      bestZ = z
      best = id
    }
  }
  return best
}

// 回傳「游標是否懸在遠景(無 DOM)卡片上」— InfiniteCanvas 據此把游標換成 grab,
// 提示這裡可拖、可 Alt 拉線(遠景卡沒有 DOM,沒這個提示使用者不知道能操作)
export function useCanvasTierPointer(container: HTMLDivElement | null): boolean {
  const [isOverFarCard, setIsOverFarCard] = useState(false)
  useEffect(() => {
    if (!container) return
    let drag: DragState | null = null
    // 上一次按在哪張找路層的卡、什麼時候:雙擊判定用
    let lastDown: { id: string; t: number } | null = null

    const flush = () => {
      if (!drag) return
      drag.rafId = null
      const zoom = useCameraStore.getState().zoom
      // 相機被自動平移推過的份也算進去,卡片才一直在游標底下
      const wantDx = (drag.pendingX - drag.startClientX - drag.panDx) / zoom
      const wantDy = (drag.pendingY - drag.startClientY - drag.panDy) / zoom
      const dx = wantDx - drag.appliedDx
      const dy = wantDy - drag.appliedDy
      if (dx !== 0 || dy !== 0) useCardStore.getState().batchMove(drag.ids, dx, dy)
      drag.appliedDx = wantDx
      drag.appliedDy = wantDy
      const cx = drag.hitBox.x + wantDx + drag.hitBox.width / 2
      const cy = drag.hitBox.y + wantDy + drag.hitBox.height / 2
      useDropTarget.getState().set(sectionAtPoint(cx, cy, useSectionStore.getState().sections))
    }

    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointerId) return
      if (!drag.moved) {
        if (
          Math.abs(e.clientX - drag.startClientX) < DRAG_THRESHOLD &&
          Math.abs(e.clientY - drag.startClientY) < DRAG_THRESHOLD
        )
          return
        drag.moved = true
        document.body.classList.add('cardbox-dragging')
        drag.autoPan = startEdgeAutoPan((dx, dy) => {
          if (!drag) return
          drag.panDx += dx
          drag.panDy += dy
          if (drag.rafId === null) drag.rafId = requestAnimationFrame(flush)
        })
      }
      drag.pendingX = e.clientX
      drag.pendingY = e.clientY
      drag.autoPan?.update(e.clientX, e.clientY)
      if (drag.rafId === null) drag.rafId = requestAnimationFrame(flush)
    }

    const onUp = () => {
      if (!drag) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      drag.autoPan?.stop()
      if (drag.rafId !== null) {
        cancelAnimationFrame(drag.rafId)
        drag.rafId = null
        if (drag.moved) flush()
      }
      const { moved, startPositions, hitId, ids } = drag
      drag = null
      document.body.classList.remove('cardbox-dragging')
      useDropTarget.getState().set(null)
      if (moved) {
        // 放手才取整(理由見 card/roundPlacements.ts),history 記的就是取整後的終點
        roundPlacements(ids)
        const placementsNow = useCardStore.getState().placements
        const records = startPositions
          .map((s) => {
            const p = placementsNow.get(s.id)
            if (!p || (p.x === s.x && p.y === s.y)) return null
            return { id: s.id, fromX: s.x, fromY: s.y, toX: p.x, toY: p.y }
          })
          .filter(
            (v): v is { id: string; fromX: number; fromY: number; toX: number; toY: number } =>
              v !== null,
          )
        if (records.length > 0) pushHistory({ kind: 'movePlacements', cards: records })
      } else {
        // 遠景卡上點一下(沒拖)= 選取它(接著可刪 / 縮放進去 / 右鍵)
        useSelectionStore.getState().set([hitId])
      }
    }

    const onDownCapture = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === 'touch') return
      const t = e.target as HTMLElement | null
      // 壓在 DOM 卡 / section / link 上 → 放行,交給它們自己的 handler
      if (
        t?.closest('[data-card]') ||
        t?.closest('[data-link]') ||
        t?.closest('[data-section]') ||
        t?.closest('[data-section-label]')
      )
        return

      const rect = container.getBoundingClientRect()
      const cam = useCameraStore.getState()
      const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, cam)
      const hitId = hitCardAtPoint(w.x, w.y)
      if (!hitId) return // 沒命中卡 → 放行給框選

      // 這個手勢由我們接管:擋掉 box-select 的 root 冒泡 handler
      e.stopPropagation()
      e.preventDefault()

      // 雙擊找路層的卡 = 飛到 zoom 1 置中並進編輯(2026-11-01 第 2 期):這層的卡沒有 DOM,
      // 字也讀不到,沒有「就地編輯」這回事;跟中景建卡、搜尋跳卡走同一條路(canvasNav.jumpToCard)
      if (!e.altKey && lastDown && lastDown.id === hitId && e.timeStamp - lastDown.t < DOUBLE_CLICK_MS) {
        lastDown = null
        jumpToCard(hitId, false)
        return
      }
      lastDown = { id: hitId, t: e.timeStamp }

      const placements = useCardStore.getState().placements
      const p = placements.get(hitId)
      if (!p) return

      // 抬到最上層(對齊 useCardDrag:任何互動都 bringToFront)
      useCardZOrderStore.getState().bringToFront(hitId)

      if (e.altKey) {
        // Alt + 拖 = 從這張遠景卡拉線;之後 move/up 由 useLinkDraftGlobal 接手
        useLinkDraft.getState().start(hitId, 'card', p.x + p.width / 2, p.y + p.height / 2)
        return
      }

      // 平移拖曳 = 移動卡片。落在選取範圍內就整組移,否則清選取只移這張
      const sel = useSelectionStore.getState().selectedIds
      let ids: string[]
      if (sel.has(hitId)) {
        ids = Array.from(sel)
      } else {
        if (sel.size > 0) useSelectionStore.getState().clear()
        ids = [hitId]
      }
      const startPositions = ids
        .map((id) => {
          const q = placements.get(id)
          return q ? { id, x: q.x, y: q.y } : null
        })
        .filter((v): v is { id: string; x: number; y: number } => v !== null)

      drag = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        pendingX: e.clientX,
        pendingY: e.clientY,
        moved: false,
        ids,
        hitId,
        hitBox: { x: p.x, y: p.y, width: p.width, height: p.height },
        startPositions,
        appliedDx: 0,
        appliedDy: 0,
        panDx: 0,
        panDy: 0,
        autoPan: null,
        rafId: null,
      }
      // window listener 而非 setPointerCapture:React 19 + Chromium mouse emulation
      // 下 setPointerCapture 後續 move 會掉事件(同 SectionFrame / useLinkDraftGlobal)
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    // hover 提示:rAF 節流的命中查詢(rbush 點查詢 µs 級),只在跨越邊界時 setState
    let hoverRafId: number | null = null
    let hoverEvent: PointerEvent | null = null
    let lastOver = false
    const flushHover = () => {
      hoverRafId = null
      const e = hoverEvent
      if (!e) return
      let over = false
      // 結構層懸停提示(第 4 期):命中的卡在螢幕上窄到自己不畫標題,才顯示
      let titleId: string | null = null
      let sx = 0
      let sy = 0
      // 拖曳中 / 拉線中不改游標(各自有 cursor 處理);壓在 DOM 元素上交給 DOM
      if (!drag && useLinkDraft.getState().fromId === null) {
        const t = e.target as HTMLElement | null
        const onDomThing =
          t?.closest('[data-card]') ||
          t?.closest('[data-link]') ||
          t?.closest('[data-section]') ||
          t?.closest('[data-section-label]')
        if (!onDomThing) {
          const rect = container.getBoundingClientRect()
          const cam = useCameraStore.getState()
          sx = e.clientX - rect.left
          sy = e.clientY - rect.top
          const w = screenToWorld(sx, sy, cam)
          const hit = hitCardAtPoint(w.x, w.y)
          over = hit !== null
          const p = hit !== null ? useCardStore.getState().placements.get(hit) : undefined
          if (p && p.width * cam.zoom < HOVER_TITLE_BELOW_W && !WAYFINDING_OFF) titleId = hit
        }
      }
      useHoverTitle.getState().set(titleId, sx, sy)
      if (over !== lastOver) {
        lastOver = over
        setIsOverFarCard(over)
      }
    }
    const onHoverMove = (e: PointerEvent) => {
      hoverEvent = e
      if (hoverRafId === null) hoverRafId = requestAnimationFrame(flushHover)
    }
    // 滾輪縮放、鍵盤平移時游標沒動,底下的卡卻換了:相機一動就拿上一個游標位置重查
    const unsubCam = useCameraStore.subscribe(() => {
      if (hoverEvent && hoverRafId === null) hoverRafId = requestAnimationFrame(flushHover)
    })
    const onLeave = () => {
      hoverEvent = null
      useHoverTitle.getState().set(null)
      if (lastOver) {
        lastOver = false
        setIsOverFarCard(false)
      }
    }

    container.addEventListener('pointerdown', onDownCapture, true)
    container.addEventListener('pointermove', onHoverMove)
    container.addEventListener('pointerleave', onLeave)
    return () => {
      container.removeEventListener('pointerdown', onDownCapture, true)
      container.removeEventListener('pointermove', onHoverMove)
      container.removeEventListener('pointerleave', onLeave)
      unsubCam()
      useHoverTitle.getState().set(null)
      if (hoverRafId !== null) cancelAnimationFrame(hoverRafId)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [container])
  return isOverFarCard
}
