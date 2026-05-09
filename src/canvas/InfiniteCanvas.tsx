import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import type { Card, CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useUiStore } from '../store/uiStore'
import { queryBounds } from '../store/spatialIndex'
import { CardView } from '../card/CardView'
import { SectionRenderer } from '../section/SectionRenderer'
import { SnapGuides } from './SnapGuides'
import { LinkRenderer } from '../link/LinkRenderer'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { pushHistory } from '../history/historyStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { CanvasLayer } from './CanvasLayer'
import { getVisibleBounds, screenToWorld } from './Viewport'
import { useGestures } from './useGestures'

// LOD 閾值:卡片螢幕寬 < 此值改走 Canvas 2D。見 DECISIONS.md 2026-05-09
const LOD_DOM_THRESHOLD_PX = 60

// 右側 sidebar 寬度,開啟時要從可見邊界扣掉這麼多 px
// 為什麼在這裡 hardcode 而不從 RightSidebar export:避免 InfiniteCanvas → app/ 的反向依賴
const SIDEBAR_WIDTH = 320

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

  // Esc:退出編輯 / 取消拖線 / 取消 link 選中 / 取消多選
  // Del/Backspace:多選優先刪卡(批次 confirm),否則刪 link
  // 編輯中不接管,讓 Slate 自己處理刪字
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        useEditingStore.getState().setEditing(null)
        useLinkDraft.getState().end()
        useLinkSelection.getState().select(null)
        useSelectionStore.getState().clear()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (useEditingStore.getState().editingCardId !== null) return
        const selIds = useSelectionStore.getState().selectedIds
        if (selIds.size > 0) {
          e.preventDefault()
          if (window.confirm(`刪除 ${selIds.size} 張卡片?`)) {
            const ids = Array.from(selIds)
            for (const id of ids) {
              const card = useCardStore.getState().cards.get(id)
              const placement = useCardStore.getState().placements.get(id)
              const affectedLinks: Link[] = []
              useLinkStore.getState().links.forEach((l) => {
                if (l.fromId === id || l.toId === id) affectedLinks.push(l)
              })
              useLinkStore.getState().removeLinksForCard(id)
              useCardStore.getState().removeCard(id)
              if (card && placement) {
                pushHistory({ kind: 'removeCard', card, placement, affectedLinks })
              }
            }
            useSelectionStore.getState().clear()
          }
          return
        }
        const linkSel = useLinkSelection.getState().selectedLinkId
        if (linkSel) {
          e.preventDefault()
          const link = useLinkStore.getState().links.get(linkSel)
          useLinkStore.getState().removeLink(linkSel)
          useLinkSelection.getState().select(null)
          if (link) pushHistory({ kind: 'removeLink', link })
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
          const link: Link = {
            id: crypto.randomUUID(),
            fromId,
            toId: targetId,
            type: 'manual',
            createdAt: Date.now(),
          }
          useLinkStore.getState().addLink(link)
          pushHistory({ kind: 'addLink', link })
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
    pushHistory({ kind: 'addCard', card, placement })
    useEditingStore.getState().setEditing(card.id)
  }

  // 框選暫態:框的螢幕座標(left, top, width, height)
  const [boxRect, setBoxRect] = useState<{
    x: number
    y: number
    w: number
    h: number
  } | null>(null)
  const boxRef = useRef<{
    pointerId: number
    startX: number
    startY: number
  } | null>(null)

  // 左鍵點空白 = 開始框選(像 Heptabase)
  // 框選結束時若沒移動(只是點一下)則當作「清空所有狀態」
  // 平移走中鍵(useGestures 處理)
  const onPointerDownEmpty = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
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

  // 視口內卡片 ID(rbush 查詢,O(log n + k))
  // sidebar 開啟時可見寬度扣掉 sidebar 寬度(避免遮在 sidebar 底下的卡也被多渲染)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const effectiveW = sidebarOpen ? Math.max(0, size.w - SIDEBAR_WIDTH) : size.w
  const visibleIds = effectiveW > 0 ? queryBounds(getVisibleBounds(cam, effectiveW, size.h)) : []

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
      onPointerMove={onContainerPointerMove}
      onPointerUp={onContainerPointerUp}
      onPointerCancel={onContainerPointerUp}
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
        {/* Section 框框,掛在卡片之下(以 zIndex:-1 後退) */}
        <SectionRenderer />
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
        {/* 拖曳對齊紅色參考線(僅單卡拖曳時顯示) */}
        <SnapGuides />
      </div>

      {/* 框選矩形 — 只在 shift+drag 期間顯示 */}
      {boxRect && (
        <div
          className="cardbox-box-select"
          style={{
            position: 'absolute',
            left: boxRect.x,
            top: boxRect.y,
            width: boxRect.w,
            height: boxRect.h,
            pointerEvents: 'none',
          }}
        />
      )}

      <div className="cardbox-hud">
        <span>cards: {cards.size}</span>
        <span>DOM: {closeIds.length}</span>
        <span>canvas: {farCount}</span>
        <span>zoom: {cam.zoom.toFixed(2)}</span>
      </div>
    </div>
  )
}
