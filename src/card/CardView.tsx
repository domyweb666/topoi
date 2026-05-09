import { memo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkStore } from '../link/linkStore'
import { CardEditor } from './CardEditor'

// 連線數 → 重要度視覺。離散 4 級,讓「重要卡片」一眼能辨識
// 顏色用暖橘金(避免跟「編輯中藍框」「link 選中藍」混淆)
type ImportanceTier = 'none' | 'low' | 'mid' | 'high'

function importanceTier(linkCount: number): ImportanceTier {
  if (linkCount === 0) return 'none'
  if (linkCount <= 2) return 'low'
  if (linkCount <= 5) return 'mid'
  return 'high'
}

function importanceStyle(tier: ImportanceTier) {
  switch (tier) {
    case 'none':
      return {
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
        borderColor: '#e0e0e0',
        borderWidth: '1px',
        background: '#fff',
      }
    case 'low':
      return {
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06), 0 0 6px rgba(245, 158, 11, 0.18)',
        borderColor: '#fcd9a3',
        borderWidth: '1px',
        background: '#fffdf5',
      }
    case 'mid':
      return {
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.08), 0 0 12px rgba(245, 158, 11, 0.32)',
        borderColor: '#f59e0b',
        borderWidth: '2px',
        background: '#fff8e6',
      }
    case 'high':
      return {
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.10), 0 0 24px rgba(217, 119, 6, 0.45)',
        borderColor: '#d97706',
        borderWidth: '2.5px',
        background: '#fef3c7',
      }
  }
}

// 角落小圓點(顏色 + 大小隨等級),hover title 顯示連線數
function ImportanceDot({ tier, count }: { tier: ImportanceTier; count: number }) {
  if (tier === 'none' || tier === 'low') return null
  const color = tier === 'high' ? '#d97706' : '#f59e0b'
  const size = tier === 'high' ? 12 : 9
  return (
    <div
      className="cardbox-importance-dot"
      title={`${count} 條連線`}
      style={{
        width: size,
        height: size,
        background: color,
        boxShadow: `0 0 ${size}px ${color}`,
      }}
    />
  )
}

// 階段 2 chunk B:雙模式分流(static / editing)。
// chunk C 會把 isEditing 分支接成 <CardEditor/>(目前只是視覺差異)
function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const resizeRef = useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    startW: number
    startH: number
  } | null>(null)
  const [isResizing, setIsResizing] = useState(false)
  const isEditing = useEditingStore((s) => s.editingCardId === card.id)
  // 重要度:訂閱「自己這張卡」的連線數,只有自己 count 變才 re-render
  const linkCount = useLinkStore((s) => s.countByCardId.get(card.id) ?? 0)
  const tier = importanceTier(linkCount)
  const importance = importanceStyle(tier)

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

  // 右鍵 = 確認刪除卡片(連帶刪 link)。
  // MVP 用原生 confirm,UI 樣式之後可再升級
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const firstLine = card.md.split('\n')[0]?.trim() || '(空白卡)'
    const preview = firstLine.length > 30 ? firstLine.slice(0, 30) + '…' : firstLine
    if (!window.confirm(`刪除這張卡片?\n${preview}`)) return
    if (useEditingStore.getState().editingCardId === card.id) {
      useEditingStore.getState().setEditing(null)
    }
    useLinkStore.getState().removeLinksForCard(card.id)
    useCardStore.getState().removeCard(card.id)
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

  // Resize handle:拖右下角同時改 width/height
  const MIN_W = 140
  const MIN_H = 80
  const MAX_W = 1200
  const MAX_H = 1200

  const onResizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    resizeRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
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
    const w = Math.max(MIN_W, Math.min(MAX_W, r.startW + dx))
    const h = Math.max(MIN_H, Math.min(MAX_H, r.startH + dy))
    useCardStore.getState().resizePlacement(card.id, w, h)
  }

  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    resizeRef.current = null
    setIsResizing(false)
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
        zIndex: isEditing ? 2000 : isDragging || isResizing ? 1000 : 0,
        cursor: isEditing ? 'text' : isDragging ? 'grabbing' : undefined,
        outline: isEditing ? '2px solid #4a9eff' : 'none',
        // 重要度視覺:連線越多 → 邊框越粗越橘、背景泛黃、有光暈、角落出現圓點
        boxShadow: importance.boxShadow,
        borderColor: importance.borderColor,
        borderWidth: importance.borderWidth,
        background: importance.background,
      }}
      className="cardbox-card"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {isEditing ? (
        <CardEditor card={card} />
      ) : (
        <div className="cardbox-card-body">{card.md}</div>
      )}
      <ImportanceDot tier={tier} count={linkCount} />
      {/* 拖線 handle:左下,hover 卡片才出現 */}
      <div
        className="cardbox-link-handle"
        onPointerDown={onLinkHandleDown}
        title="拖到另一張卡建立連結"
      >
        →
      </div>
      {/* Resize handle:右下角,hover 卡片才出現 */}
      <div
        className="cardbox-resize-handle"
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeUp}
        onPointerCancel={onResizeUp}
        title="拖曳改變卡片大小"
      />
    </div>
  )
}

export const CardView = memo(CardViewImpl)
