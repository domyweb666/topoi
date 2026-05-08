import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import type { Card, CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { queryBounds } from '../store/spatialIndex'
import { CardView } from '../card/CardView'
import { getVisibleBounds, screenToWorld } from './Viewport'
import { useGestures } from './useGestures'

const NEW_CARD_WIDTH = 240
const NEW_CARD_HEIGHT = 140

function makeNewCard(worldX: number, worldY: number): { card: Card; placement: CardPlacement } {
  const id = crypto.randomUUID()
  const now = Date.now()
  return {
    card: { id, md: '', metadata: {}, createdAt: now, updatedAt: now },
    // 卡片中心對齊雙擊位置
    placement: {
      cardId: id,
      x: worldX - NEW_CARD_WIDTH / 2,
      y: worldY - NEW_CARD_HEIGHT / 2,
      width: NEW_CARD_WIDTH,
      height: NEW_CARD_HEIGHT,
    },
  }
}

// 視口虛擬化:只渲染視口內的卡片(CLAUDE.md §3.1 鐵則)
// 平移縮放走 CSS transform,不每張卡重算 left/top
export function InfiniteCanvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  const cam = useCameraStore()
  const cards = useCardStore((s) => s.cards)
  const placements = useCardStore((s) => s.placements)

  useLayoutEffect(() => {
    if (containerRef.current) setContainer(containerRef.current)
  }, [])

  const isPanning = useGestures(container)

  // 監聽 container 尺寸變化
  useEffect(() => {
    if (!container) return
    const ro = new ResizeObserver(() => {
      setSize({ w: container.clientWidth, h: container.clientHeight })
    })
    ro.observe(container)
    setSize({ w: container.clientWidth, h: container.clientHeight })
    return () => ro.disconnect()
  }, [container])

  // Esc 退出編輯
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useEditingStore.getState().setEditing(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 雙擊空白 = 新增卡片並進入編輯
  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null
    if (t?.closest('[data-card]')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const w = screenToWorld(sx, sy, cam)
    const { card, placement } = makeNewCard(w.x, w.y)
    useCardStore.getState().addCard(card, placement)
    useEditingStore.getState().setEditing(card.id)
  }

  // 點空白(單擊)= 退出編輯
  const onPointerDownEmpty = (e: ReactMouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null
    if (t?.closest('[data-card]')) return
    if (useEditingStore.getState().editingCardId !== null) {
      useEditingStore.getState().setEditing(null)
    }
  }

  // 視口內卡片 ID(rbush 查詢,O(log n + k))
  const visibleIds = size.w > 0 ? queryBounds(getVisibleBounds(cam, size.w, size.h)) : []

  return (
    <div
      ref={containerRef}
      className="cardbox-canvas"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        cursor: isPanning ? 'grabbing' : 'default',
        touchAction: 'none',
      }}
      onDoubleClick={onDoubleClick}
      onPointerDown={onPointerDownEmpty}
    >
      <div
        className="cardbox-world"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.zoom})`,
          transformOrigin: '0 0',
          willChange: 'transform',
        }}
      >
        {visibleIds.map((id) => {
          const card = cards.get(id)
          const placement = placements.get(id)
          return card && placement ? (
            <CardView key={id} card={card} placement={placement} />
          ) : null
        })}
      </div>

      <div className="cardbox-hud">
        <span>cards: {cards.size}</span>
        <span>visible: {visibleIds.length}</span>
        <span>zoom: {cam.zoom.toFixed(2)}</span>
      </div>
    </div>
  )
}
