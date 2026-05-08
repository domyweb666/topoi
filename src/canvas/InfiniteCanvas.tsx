import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { queryBounds } from '../store/spatialIndex'
import { CardView } from '../card/CardView'
import { getVisibleBounds } from './Viewport'
import { useGestures } from './useGestures'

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
        // 預設保留系統箭頭(grab 開掌在淺色背景幾乎透明,
        // 之前用 cursor: grab 結果游標看起來「消失」)
        cursor: isPanning ? 'grabbing' : 'default',
        touchAction: 'none',
      }}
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
        <span>
          zoom: {cam.zoom.toFixed(2)}
        </span>
      </div>
    </div>
  )
}
