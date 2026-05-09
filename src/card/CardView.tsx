import { Suspense, lazy, memo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkStore } from '../link/linkStore'

// Slate 編輯器 lazy load:第一次有人雙擊卡進編輯才下載
// (主 bundle 不背 Slate 的 100KB+,進入編輯時 Suspense fallback 顯示靜態內容)
const CardEditor = lazy(() => import('./CardEditor').then((m) => ({ default: m.CardEditor })))

// 連線數 → 重要度。只用「外框粗細與深淺」做區分(中性灰階,無色彩干擾)
// 卡片本身的內容、背景、陰影都不變,只是邊框越深越粗
type ImportanceTier = 'none' | 'low' | 'mid' | 'high'

function importanceTier(linkCount: number): ImportanceTier {
  if (linkCount === 0) return 'none'
  if (linkCount <= 2) return 'low'
  if (linkCount <= 5) return 'mid'
  return 'high'
}

const STANDARD_SHADOW =
  '0 1px 2px rgba(15, 15, 30, 0.04), 0 8px 24px -12px rgba(15, 15, 30, 0.08)'

function importanceStyle(tier: ImportanceTier) {
  switch (tier) {
    case 'none':
      return { boxShadow: STANDARD_SHADOW, borderColor: '#e8e8ed', borderWidth: '0.5px' }
    case 'low': // 1-2 條
      return { boxShadow: STANDARD_SHADOW, borderColor: '#c8c8d0', borderWidth: '1.5px' }
    case 'mid': // 3-5 條
      return { boxShadow: STANDARD_SHADOW, borderColor: '#5d5d6c', borderWidth: '2.5px' }
    case 'high': // 6+ 條
      return { boxShadow: STANDARD_SHADOW, borderColor: '#0f0f17', borderWidth: '4px' }
  }
}

// 階段 2 chunk B:雙模式分流(static / editing)。
// chunk C 會把 isEditing 分支接成 <CardEditor/>(目前只是視覺差異)
function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  // dragRef.ids 是「這次 drag 要一起動的卡片 ID 集合」
  // — 普通拖 = 只動自己;選中後拖 = 整批一起動
  const dragRef = useRef<{
    pointerId: number
    lastX: number
    lastY: number
    ids: string[]
  } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const isSelected = useSelectionStore((s) => s.selectedIds.has(card.id))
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
    if (isEditing) return

    // Cmd/Ctrl + 點 = toggle 多選,不啟動 drag
    if (e.metaKey || e.ctrlKey) {
      useSelectionStore.getState().toggle(card.id)
      return
    }

    // 動別張卡 = 退出他卡的編輯(讓 CardEditor unmount cleanup flush 存檔)
    const editingId = useEditingStore.getState().editingCardId
    if (editingId !== null && editingId !== card.id) {
      useEditingStore.getState().setEditing(null)
    }

    // 決定本次 drag 帶誰一起動:
    // 點到的卡在多選裡 → 整批一起拖
    // 點到的卡不在多選裡 → 清空多選,單獨拖自己
    const sel = useSelectionStore.getState().selectedIds
    let ids: string[]
    if (sel.has(card.id)) {
      ids = Array.from(sel)
    } else {
      if (sel.size > 0) useSelectionStore.getState().clear()
      ids = [card.id]
    }

    dragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, ids }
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
    // batchMove 一次更新所有選中卡片(單卡時退化成只動一張)
    useCardStore.getState().batchMove(drag.ids, dx, dy)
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
        outline: isEditing
          ? '2px solid #4a9eff'
          : isSelected
            ? '2px dashed #4a9eff'
            : 'none',
        outlineOffset: isSelected && !isEditing ? '2px' : undefined,
        // 重要度只在外框反映:連線越多越深越粗
        boxShadow: importance.boxShadow,
        borderColor: importance.borderColor,
        borderWidth: importance.borderWidth,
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
        <Suspense fallback={<div className="cardbox-card-body">{card.md}</div>}>
          <CardEditor card={card} />
        </Suspense>
      ) : (
        <div className="cardbox-card-body">{card.md}</div>
      )}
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
