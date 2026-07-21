import { useEffect } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { queryBounds } from '../store/spatialIndex'
import { pushHistory } from '../history/historyStore'
import { setSnapDragBusy } from './snapshotScheduler'
import { screenToWorld } from './Viewport'

// 遠景(Canvas tier)互動層。
//
// 問題:zoom 夠小的卡片沒有 DOM(useFoveaIds 把它們降級成 canvas 色塊),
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
  lastClientX: number
  lastClientY: number
  pendingX: number
  pendingY: number
  moved: boolean
  ids: string[]
  hitId: string
  startPositions: { id: string; x: number; y: number }[]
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

export function useCanvasTierPointer(container: HTMLDivElement | null) {
  useEffect(() => {
    if (!container) return
    let drag: DragState | null = null

    const flush = () => {
      if (!drag) return
      drag.rafId = null
      const zoom = useCameraStore.getState().zoom
      const dx = (drag.pendingX - drag.lastClientX) / zoom
      const dy = (drag.pendingY - drag.lastClientY) / zoom
      drag.lastClientX = drag.pendingX
      drag.lastClientY = drag.pendingY
      if (dx !== 0 || dy !== 0) useCardStore.getState().batchMove(drag.ids, dx, dy)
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
        // 拖曳期間暫停背景快照生成,別跟 60fps 搶主執行緒(對齊 useCardDrag)
        setSnapDragBusy(true)
        document.body.classList.add('cardbox-dragging')
      }
      drag.pendingX = e.clientX
      drag.pendingY = e.clientY
      if (drag.rafId === null) drag.rafId = requestAnimationFrame(flush)
    }

    const onUp = () => {
      if (!drag) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (drag.rafId !== null) {
        cancelAnimationFrame(drag.rafId)
        drag.rafId = null
        if (drag.moved) flush()
      }
      const { moved, startPositions, hitId } = drag
      drag = null
      setSnapDragBusy(false)
      document.body.classList.remove('cardbox-dragging')
      if (moved) {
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
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        pendingX: e.clientX,
        pendingY: e.clientY,
        moved: false,
        ids,
        hitId,
        startPositions,
        rafId: null,
      }
      // window listener 而非 setPointerCapture:React 19 + Chromium mouse emulation
      // 下 setPointerCapture 後續 move 會掉事件(同 SectionFrame / useLinkDraftGlobal)
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    container.addEventListener('pointerdown', onDownCapture, true)
    return () => {
      container.removeEventListener('pointerdown', onDownCapture, true)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [container])
}
