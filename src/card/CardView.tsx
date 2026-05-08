import { memo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkDraft } from '../link/linkDraft'
import { CardEditor } from './CardEditor'

// 階段 2 chunk B:雙模式分流(static / editing)。
// chunk C 會把 isEditing 分支接成 <CardEditor/>(目前只是視覺差異)
function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const isEditing = useEditingStore((s) => s.editingCardId === card.id)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    // 編輯中不啟動 drag(讓裡面的編輯器接事件)
    if (isEditing) return
    // 動別張卡 = 退出他卡的編輯(讓 CardEditor 的 unmount cleanup flush 存檔)
    const editingId = useEditingStore.getState().editingCardId
    if (editingId !== null && editingId !== card.id) {
      useEditingStore.getState().setEditing(null)
    }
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

  // 雙擊 = 進入編輯
  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    useEditingStore.getState().setEditing(card.id)
  }

  // 拖線 handle pointerdown:啟動 link draft,座標暫設為來源卡中心
  // 後續 pointermove/up 由 InfiniteCanvas 全域監聽處理(用 elementFromPoint 找目標)
  const onLinkHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.preventDefault()
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    useLinkDraft.getState().start(card.id, cx, cy)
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
        zIndex: isEditing ? 2000 : isDragging ? 1000 : 0,
        cursor: isEditing ? 'text' : isDragging ? 'grabbing' : undefined,
        // 編輯中加藍框,chunk B 用這個視覺確認 editingStore 有接通
        outline: isEditing ? '2px solid #4a9eff' : 'none',
      }}
      className="cardbox-card"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      {isEditing ? (
        <CardEditor card={card} />
      ) : (
        <div className="cardbox-card-body">{card.md}</div>
      )}
      {/* 拖線 handle:hover 卡片才出現,從這裡 pointerdown 開始拖線 */}
      <div
        className="cardbox-link-handle"
        onPointerDown={onLinkHandleDown}
        title="拖到另一張卡建立連結"
      >
        →
      </div>
    </div>
  )
}

export const CardView = memo(CardViewImpl)
