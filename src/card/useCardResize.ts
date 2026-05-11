import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { applyResize, type ResizeDir } from './resizeHandles'
import { pushHistory } from '../history/historyStore'

// 從 CardView 抽出 — 遷就 CLAUDE.md 400 行上限。邏輯一字未改。

const MIN_W = 140
const MIN_H = 80
const MAX_W = 1200
const MAX_H = 1200

interface ResizeState {
  pointerId: number
  dir: ResizeDir
  startClientX: number
  startClientY: number
  startX: number
  startY: number
  startW: number
  startH: number
}

interface Result {
  isResizing: boolean
  makeResizeDown: (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => void
  onResizeMove: (e: ReactPointerEvent<HTMLDivElement>) => void
  onResizeUp: (e: ReactPointerEvent<HTMLDivElement>) => void
}

export function useCardResize(cardId: string, placement: CardPlacement): Result {
  const resizeRef = useRef<ResizeState | null>(null)
  const [isResizing, setIsResizing] = useState(false)

  const makeResizeDown =
    (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      useCardZOrderStore.getState().bringToFront(cardId)
      resizeRef.current = {
        pointerId: e.pointerId,
        dir,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: placement.x,
        startY: placement.y,
        startW: placement.width,
        startH: placement.height,
      }
      setIsResizing(true)
    }

  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r || r.pointerId !== e.pointerId) return
    const zoom = useCameraStore.getState().zoom
    const dx = (e.clientX - r.startClientX) / zoom
    const dy = (e.clientY - r.startClientY) / zoom
    const next = applyResize(
      { x: r.startX, y: r.startY, width: r.startW, height: r.startH },
      r.dir,
      dx,
      dy,
      { minW: MIN_W, minH: MIN_H, maxW: MAX_W, maxH: MAX_H },
    )
    useCardStore.getState().setPlacementBox(cardId, next.x, next.y, next.width, next.height)
  }

  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    resizeRef.current = null
    setIsResizing(false)
    const after = useCardStore.getState().placements.get(cardId)
    if (
      after &&
      (after.x !== r.startX ||
        after.y !== r.startY ||
        after.width !== r.startW ||
        after.height !== r.startH)
    ) {
      pushHistory({
        kind: 'resizeCard',
        id: cardId,
        before: { x: r.startX, y: r.startY, width: r.startW, height: r.startH },
        after: { x: after.x, y: after.y, width: after.width, height: after.height },
      })
    }
  }

  return { isResizing, makeResizeDown, onResizeMove, onResizeUp }
}
