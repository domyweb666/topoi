import { memo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'

// 階段 2 chunk A:純靜態視圖 + 卡片拖曳。
// chunk B 會加上「editingCardId === id 時改掛 CardEditor」分支
function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    dragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const zoom = useCameraStore.getState().zoom
    const dx = (e.clientX - drag.lastX) / zoom
    const dy = (e.clientY - drag.lastY) / zoom
    drag.lastX = e.clientX
    drag.lastY = e.clientY
    // 從 store 讀最新 placement,避免 event 比 React re-render 快的競態
    const current = useCardStore.getState().placements.get(card.id)
    if (!current) return
    useCardStore.getState().movePlacement(card.id, current.x + dx, current.y + dy)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    dragRef.current = null
    setIsDragging(false)
  }

  return (
    <div
      data-card={card.id}
      style={{
        position: 'absolute',
        left: placement.x,
        top: placement.y,
        width: placement.width,
        height: placement.height,
        zIndex: isDragging ? 1000 : 0,
        cursor: isDragging ? 'grabbing' : undefined,
      }}
      className="cardbox-card"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="cardbox-card-body">{card.md}</div>
    </div>
  )
}

export const CardView = memo(CardViewImpl)
