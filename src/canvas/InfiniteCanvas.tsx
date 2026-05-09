import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import type { Card, CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { queryBounds } from '../store/spatialIndex'
import { CardView } from '../card/CardView'
import { LinkRenderer } from '../link/LinkRenderer'
import { useLinkStore } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { CanvasLayer } from './CanvasLayer'
import { getVisibleBounds, screenToWorld } from './Viewport'
import { useGestures } from './useGestures'

// LOD 閾值:卡片螢幕寬 < 此值改走 Canvas 2D。見 DECISIONS.md 2026-05-09
const LOD_DOM_THRESHOLD_PX = 60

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

  // Esc 退出編輯 / 取消拖線 / 取消 link 選中
  // Del/Backspace 刪除選中的 link(編輯中時不接管,讓編輯器處理刪字)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        useEditingStore.getState().setEditing(null)
        useLinkDraft.getState().end()
        useLinkSelection.getState().select(null)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // 編輯中讓 Slate 處理(別把 backspace 吃掉變成刪 link)
        if (useEditingStore.getState().editingCardId !== null) return
        const sel = useLinkSelection.getState().selectedLinkId
        if (sel) {
          e.preventDefault()
          useLinkStore.getState().removeLink(sel)
          useLinkSelection.getState().select(null)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 拖線中的全域 pointermove / pointerup
  // 訂閱 fromId 變化作為 effect 的觸發訊號(只有「開始拖 / 結束拖」才會 re-bind)
  const draftActive = useLinkDraft((s) => s.fromId !== null)
  useEffect(() => {
    if (!draftActive || !container) return
    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const w = screenToWorld(sx, sy, useCameraStore.getState())
      useLinkDraft.getState().move(w.x, w.y)
    }
    const onUp = (e: PointerEvent) => {
      const fromId = useLinkDraft.getState().end()
      if (!fromId) return
      const targetEl = document.elementFromPoint(e.clientX, e.clientY)
      const cardEl = targetEl instanceof HTMLElement ? targetEl.closest('[data-card]') : null
      const targetId = cardEl?.getAttribute('data-card') ?? null
      if (targetId && targetId !== fromId) {
        // 同一對 from→to 已存在就不重複建(避免 hover handle 多按幾次堆成一堆同方向 link)
        const existing = Array.from(useLinkStore.getState().links.values()).some(
          (l) => l.fromId === fromId && l.toId === targetId,
        )
        if (!existing) {
          useLinkStore.getState().addLink({
            id: crypto.randomUUID(),
            fromId,
            toId: targetId,
            type: 'manual',
            createdAt: Date.now(),
          })
        }
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [draftActive, container])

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

  // 點空白(單擊)= 退出編輯 + 取消 link 選中
  // 注意:link click 已 stopPropagation,所以這裡不會被 link click 觸發
  const onPointerDownEmpty = (e: ReactMouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null
    if (t?.closest('[data-card]')) return
    if (useEditingStore.getState().editingCardId !== null) {
      useEditingStore.getState().setEditing(null)
    }
    if (useLinkSelection.getState().selectedLinkId !== null) {
      useLinkSelection.getState().select(null)
    }
  }

  // 視口內卡片 ID(rbush 查詢,O(log n + k))
  const visibleIds = size.w > 0 ? queryBounds(getVisibleBounds(cam, size.w, size.h)) : []

  // LOD:DOM tier 是疊加層,Canvas 永遠畫全部
  // 螢幕寬 ≥ 閾值的卡片才在 DOM 多渲染一份(可編輯、可互動)
  // 切換 tier 時 Canvas 色塊已就緒,視覺無空白
  const closeIds: string[] = []
  for (const id of visibleIds) {
    const p = placements.get(id)
    if (!p) continue
    if (p.width * cam.zoom >= LOD_DOM_THRESHOLD_PX) closeIds.push(id)
  }
  const farCount = visibleIds.length - closeIds.length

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
      {/* LOD 底層:Canvas 永遠把可見卡片畫成色塊。DOM tier 是疊加 */}
      <CanvasLayer allIds={visibleIds} size={size} cam={cam} />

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
        {/* SVG 連線跨 tier 全畫(端點是 Canvas tier 也照樣連) */}
        <LinkRenderer visibleCardIds={visibleIds} />
        {/* DOM tier:只渲染近景卡片 */}
        {closeIds.map((id) => {
          const card = cards.get(id)
          const placement = placements.get(id)
          return card && placement ? (
            <CardView key={id} card={card} placement={placement} />
          ) : null
        })}
      </div>

      <div className="cardbox-hud">
        <span>cards: {cards.size}</span>
        <span>DOM: {closeIds.length}</span>
        <span>canvas: {farCount}</span>
        <span>zoom: {cam.zoom.toFixed(2)}</span>
      </div>
    </div>
  )
}
