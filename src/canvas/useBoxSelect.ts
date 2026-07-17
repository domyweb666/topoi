import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkSelection } from '../link/linkSelection'
import { queryBounds } from '../store/spatialIndex'
import { screenToWorld } from './Viewport'

export type BoxRect = { x: number; y: number; w: number; h: number } | null

// 左鍵點空白 = 開始框選(像 Heptabase)
// 框選結束時若沒移動(只是點一下)則當作「清空所有狀態」
// 平移走中鍵(useGestures 處理)
export function useBoxSelect() {
  const [boxRect, setBoxRect] = useState<BoxRect>(null)
  const boxRef = useRef<{ pointerId: number; startX: number; startY: number } | null>(null)

  const onPointerDownEmpty = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // 觸控讓路給 useGestures 的單指平移(觸控筆電沒有中鍵可平移;
    // 框選留給滑鼠 / 觸控板,2026-07-17)
    if (e.pointerType === 'touch') return
    const t = e.target as HTMLElement | null
    // section label / 邊框 hit bar 也要排除,否則拖 section 時框選會搶走 pointer capture
    if (
      t?.closest('[data-card]') ||
      t?.closest('[data-link]') ||
      t?.closest('[data-section]') ||
      t?.closest('[data-section-label]')
    )
      return

    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    boxRef.current = { pointerId: e.pointerId, startX: sx, startY: sy }
    setBoxRect({ x: sx, y: sy, w: 0, h: 0 })
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onContainerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!boxRef.current || boxRef.current.pointerId !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = e.clientX - rect.left
    const cy = e.clientY - rect.top
    setBoxRect({
      x: Math.min(boxRef.current.startX, cx),
      y: Math.min(boxRef.current.startY, cy),
      w: Math.abs(cx - boxRef.current.startX),
      h: Math.abs(cy - boxRef.current.startY),
    })
  }

  const onContainerPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!boxRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    if (boxRect && boxRect.w > 4 && boxRect.h > 4) {
      // 螢幕 box → 世界 box
      const cam = useCameraStore.getState()
      const tl = screenToWorld(boxRect.x, boxRect.y, cam)
      const br = screenToWorld(boxRect.x + boxRect.w, boxRect.y + boxRect.h, cam)
      const ids = queryBounds({ minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y })
      useSelectionStore.getState().set(ids)
    } else {
      // 沒拖出框 → 視為單純點空白,清狀態
      if (useEditingStore.getState().editingCardId !== null) {
        useEditingStore.getState().setEditing(null)
      }
      if (useLinkSelection.getState().selectedLinkId !== null) {
        useLinkSelection.getState().select(null)
      }
      if (useSelectionStore.getState().selectedIds.size > 0) {
        useSelectionStore.getState().clear()
      }
    }
    boxRef.current = null
    setBoxRect(null)
  }

  return { boxRect, onPointerDownEmpty, onContainerPointerMove, onContainerPointerUp }
}
