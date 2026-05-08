import { memo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'

// 階段 1:純靜態視圖 + 卡片拖曳。階段 2 會把雙擊接成「進入編輯模式」
function CardViewImpl({ card }: { card: Card }) {
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // 不要冒泡到 useGestures 的 React 層(雖然 useGestures 用 native 監聽器,
    // 它有 data-card guard 已擋下,這個 stopPropagation 是雙保險)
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
    // 直接從 store 讀最新位置,避免「event 比 React re-render 快」的競態
    // (props 的 card.x/y 可能是上一幀的舊值,造成跳動)
    const cards = useCardStore.getState().cards
    const current = cards.get(card.id)
    if (!current) return
    useCardStore.getState().upsert({ ...current, x: current.x + dx, y: current.y + dy })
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
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
        // 拖曳中強制蓋在所有卡片上方,避免被相鄰卡片遮住造成「鬼影感」
        zIndex: isDragging ? 1000 : 0,
        // 預設不換 cursor(grab 開掌在 Windows 淺色背景幾乎看不見),
        // 只在實際拖曳時用 grabbing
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
