import { Suspense, lazy, memo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { MarkdownView } from './MarkdownView'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useUiStore } from '../store/uiStore'
import { useLinkStore } from '../link/linkStore'
import { useCardContextMenu } from './cardContextMenuStore'
import { CardHeaderToolbar } from './CardHeaderToolbar'
import { extractTags } from './tags'
import { applyResize, cursorFor, type ResizeDir } from './resizeHandles'
import { computeSnap } from '../canvas/snap'
import { useSnapStore } from '../store/snapStore'
import { queryBounds } from '../store/spatialIndex'
import { pushHistory } from '../history/historyStore'

// collapsed 卡高(只夠塞一行標題)
// 摺疊卡高度 — 跟標題字級 + padding 配合,讓「知勝」這種兩字標題視覺夠飽滿
const COLLAPSED_HEIGHT = 52

// 取卡片 md 的第一行當標題,去掉行首 markdown heading 標記與 list bullet
function firstLineTitle(md: string): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  return line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
}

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

// 重要度只用邊框表達,陰影由 .cardbox-card CSS 統一控制(才能 hover 抬升)
// none 用 transparent 讓「沒重要度」的卡看起來無邊框,只剩陰影(對齊 Heptabase 視覺)
function importanceStyle(tier: ImportanceTier) {
  switch (tier) {
    case 'none':
      return { borderColor: 'transparent', borderWidth: '0.5px' }
    case 'low': // 1-2 條
      return { borderColor: '#c8c8d0', borderWidth: '1.5px' }
    case 'mid': // 3-5 條
      return { borderColor: '#5d5d6c', borderWidth: '2.5px' }
    case 'high': // 6+ 條
      return { borderColor: '#0f0f17', borderWidth: '3px' }
  }
}

// 階段 2 chunk B:雙模式分流(static / editing)。
// chunk C 會把 isEditing 分支接成 <CardEditor/>(目前只是視覺差異)
function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  // dragRef.ids 是「這次要一起動的卡片 ID 集合」
  // moved=false 直到滑超過 threshold 才算真正在拖,不然當作單擊 → 進編輯
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    lastX: number
    lastY: number
    moved: boolean
    ids: string[]
    // snap 用:單卡拖曳時記錄 placement 起始 box 與已套用的 snap 修正,
    // 才能在每次 move 重新計算「無 snap 應該到的位置」
    startBoxX: number
    startBoxY: number
    snapDx: number
    snapDy: number
    // history 用:整批的起始位置,pointerUp 時跟最終位置 diff 推一筆 movePlacements
    startPositions: { id: string; x: number; y: number }[]
  } | null>(null)
  const DRAG_THRESHOLD = 4
  const [isDragging, setIsDragging] = useState(false)
  const isSelected = useSelectionStore((s) => s.selectedIds.has(card.id))
  const resizeRef = useRef<{
    pointerId: number
    dir: ResizeDir
    startClientX: number
    startClientY: number
    startX: number
    startY: number
    startW: number
    startH: number
  } | null>(null)
  const [isResizing, setIsResizing] = useState(false)
  const isEditingRaw = useEditingStore((s) => s.editingCardId === card.id)
  const fullscreenCardId = useUiStore((s) => s.fullscreenCardId)
  // 全螢幕開啟時,FullscreenCard 自己掛一個 Slate editor;這張卡 inline 不再渲染 editor
  // 避免雙 Slate 同源衝突(autosave / undo / IME 都會打架)
  const isEditing = isEditingRaw && fullscreenCardId !== card.id
  // 重要度:訂閱「自己這張卡」的連線數,只有自己 count 變才 re-render
  const linkCount = useLinkStore((s) => s.countByCardId.get(card.id) ?? 0)
  const tier = importanceTier(linkCount)
  const importance = importanceStyle(tier)
  // 反向連結數:有別卡指過來才顯示徽章。回傳 primitive 讓 zustand Object.is 短路 re-render
  const backlinkCount = useLinkStore((s) => {
    let n = 0
    s.links.forEach((l) => {
      if (l.toId === card.id) n += 1
    })
    return n
  })

  const collapsed = placement.collapsed === true

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // 點到頂部工具列按鈕時,讓 toolbar 自己處理(它已 stopPropagation),這裡不做事
    const tgt = e.target as HTMLElement | null
    if (tgt?.closest('[data-card-toolbar]')) return
    e.stopPropagation()
    if (isEditing) return
    // collapsed 卡片只當「拖曳 / 多選 / 展開」用,不可進編輯,點擊由 onClick 展開
    if (collapsed) {
      // 多選 / 拖曳邏輯仍要走,但禁止 click → 進入編輯(下方 onPointerUp 會吃掉這個分支)
    }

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

    const placementsNow = useCardStore.getState().placements
    const startPositions = ids
      .map((id) => {
        const p = placementsNow.get(id)
        return p ? { id, x: p.x, y: p.y } : null
      })
      .filter((v): v is { id: string; x: number; y: number } => v !== null)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      ids,
      startBoxX: placement.x,
      startBoxY: placement.y,
      snapDx: 0,
      snapDy: 0,
      startPositions,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    // 不立刻 setIsDragging(true),要等過 threshold
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    if (!drag.moved) {
      // 只有移動超過 threshold 才當作真正在拖
      const totalDx = e.clientX - drag.startX
      const totalDy = e.clientY - drag.startY
      if (Math.abs(totalDx) < DRAG_THRESHOLD && Math.abs(totalDy) < DRAG_THRESHOLD) return
      drag.moved = true
      setIsDragging(true)
    }
    const zoom = useCameraStore.getState().zoom

    // 多選整批拖:不做 snap,維持既有相對位置
    if (drag.ids.length > 1) {
      const dx = (e.clientX - drag.lastX) / zoom
      const dy = (e.clientY - drag.lastY) / zoom
      drag.lastX = e.clientX
      drag.lastY = e.clientY
      useCardStore.getState().batchMove(drag.ids, dx, dy)
      return
    }

    // 單卡拖:把「自起點累積的 client delta」轉世界座標,算出無 snap 應到的位置,
    // 再丟 computeSnap 看要不要貼齊。snapDx/Dy 累積進 dragRef,下一次要扣回去。
    const totalDx = (e.clientX - drag.startX) / zoom
    const totalDy = (e.clientY - drag.startY) / zoom
    const targetX = drag.startBoxX + totalDx
    const targetY = drag.startBoxY + totalDy

    // 候選 others:視口內的卡(扣掉自己),snap threshold = 螢幕 6px 換算世界距離
    const placements = useCardStore.getState().placements
    const cam = useCameraStore.getState()
    const padding = 100 / cam.zoom
    const visW = (typeof window !== 'undefined' ? window.innerWidth : 1280) / cam.zoom
    const visH = (typeof window !== 'undefined' ? window.innerHeight : 720) / cam.zoom
    const minX = -cam.x / cam.zoom - padding
    const minY = -cam.y / cam.zoom - padding
    const ids = queryBounds({ minX, minY, maxX: minX + visW + padding * 2, maxY: minY + visH + padding * 2 })
    const others: { x: number; y: number; width: number; height: number }[] = []
    for (const otherId of ids) {
      if (otherId === card.id) continue
      const p = placements.get(otherId)
      if (!p) continue
      others.push({ x: p.x, y: p.y, width: p.width, height: p.height })
    }
    const threshold = 6 / cam.zoom
    const snap = computeSnap(
      { x: targetX, y: targetY, width: placement.width, height: placement.height },
      others,
      threshold
    )
    useSnapStore.getState().setGuides(snap.guides)

    // 套到 store:用 movePlacement(絕對位置)而非 batchMove(相對 delta),
    // 這樣 snap 修正不會「漂走」(把 last client 同步推進避免下一輪累積)
    useCardStore.getState().movePlacement(card.id, snap.x, snap.y)
    drag.lastX = e.clientX
    drag.lastY = e.clientY
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    const wasClick = !drag.moved
    const startPositions = drag.startPositions
    dragRef.current = null
    setIsDragging(false)
    useSnapStore.getState().clear()
    // 真正有移動才推 history(避免 0 位移也記一筆)
    if (!wasClick) {
      const placementsNow = useCardStore.getState().placements
      const records = startPositions
        .map((s) => {
          const p = placementsNow.get(s.id)
          if (!p) return null
          if (p.x === s.x && p.y === s.y) return null
          return { id: s.id, fromX: s.x, fromY: s.y, toX: p.x, toY: p.y }
        })
        .filter((v): v is { id: string; fromX: number; fromY: number; toX: number; toY: number } => v !== null)
      if (records.length > 0) pushHistory({ kind: 'movePlacements', cards: records })
    }
    // 沒拖動 → 視為單擊 → 進入編輯(對齊 Heptabase);collapsed 卡片不進編輯
    if (wasClick && !collapsed) {
      useEditingStore.getState().setEditing(card.id)
    }
  }

  // 雙擊 = 進入編輯(collapsed 時雙擊改為展開,不進編輯)
  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (collapsed) {
      useCardStore.getState().setCollapsed(card.id, false)
      return
    }
    useEditingStore.getState().setEditing(card.id)
  }

  // 右鍵 = 開自訂選單(刪除 / 匯出 PNG / PDF / .md)
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    useCardContextMenu.getState().open(card.id, e.clientX, e.clientY)
  }

  // 拉連線改由 toolbar 右側按鈕觸發(CardHeaderToolbar),這裡不再有獨立 handle

  // Resize handle:拖右下角同時改 width/height
  const MIN_W = 140
  const MIN_H = 80
  const MAX_W = 1200
  const MAX_H = 1200

  const makeResizeDown = (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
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
      { minW: MIN_W, minH: MIN_H, maxW: MAX_W, maxH: MAX_H }
    )
    useCardStore.getState().setPlacementBox(card.id, next.x, next.y, next.width, next.height)
  }

  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    resizeRef.current = null
    setIsResizing(false)
    const after = useCardStore.getState().placements.get(card.id)
    if (after && (after.x !== r.startX || after.y !== r.startY || after.width !== r.startW || after.height !== r.startH)) {
      pushHistory({
        kind: 'resizeCard',
        id: card.id,
        before: { x: r.startX, y: r.startY, width: r.startW, height: r.startH },
        after: { x: after.x, y: after.y, width: after.width, height: after.height },
      })
    }
  }

  // collapsed 時鎖卡高 = 36px;展開恢復 placement.height
  const renderHeight = collapsed ? COLLAPSED_HEIGHT : placement.height

  // tags(非編輯非 collapsed 時顯示)— extractTags 自帶 LRU,5000 卡上限不會爆
  const tags = !isEditing && !collapsed ? extractTags(card.md) : []
  const visibleTags = tags.slice(0, 3)
  const moreTags = tags.length - visibleTags.length

  const onTagClick = (tag: string) => (e: ReactMouseEvent<HTMLSpanElement>) => {
    e.stopPropagation()
    useUiStore.getState().setSelectedTag(tag)
    useUiStore.getState().setSidebarOpen(true)
  }

  // metadata.color → 整張卡背景色(對齊 Heptabase 視覺;原本 4px 左條已棄用)
  // 用 color-mix 取低飽和度色票:18% 飽和疊在白底
  const colorAccent = (card.metadata['color'] as string | undefined) ?? null
  const cardBg = colorAccent
    ? `color-mix(in srgb, ${colorAccent} 22%, white)`
    : '#ffffff'

  return (
    <div
      data-card={card.id}
      style={{
        position: 'absolute',
        left: placement.x,
        top: placement.y,
        width: placement.width,
        height: renderHeight,
        zIndex: isEditing ? 2000 : isDragging || isResizing ? 1000 : 0,
        cursor: isEditing ? 'text' : isDragging ? 'grabbing' : undefined,
        outline: isEditing
          ? '2px solid #7c5cff'
          : isSelected
            ? '2px dashed #7c5cff'
            : 'none',
        outlineOffset: isSelected && !isEditing ? '2px' : undefined,
        // 重要度只反映在外框:連線越多越深越粗。陰影交給 CSS 統一處理。
        borderColor: importance.borderColor,
        borderWidth: importance.borderWidth,
        padding: collapsed ? '8px 14px' : undefined,
        background: cardBg,
      }}
      className="cardbox-card"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {/* 頂部工具列(hover 才出現),編輯時不顯示避免遮擋輸入 */}
      {!isEditing && <CardHeaderToolbar cardId={card.id} placement={placement} />}
      {!isEditing && !collapsed && backlinkCount > 0 && (
        <span
          className="cardbox-backlink-badge"
          title={`${backlinkCount} 張卡連到這裡`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            useUiStore.getState().setSidebarOpen(true)
            useUiStore.getState().setSidebarTab('backlinks')
            useEditingStore.getState().setEditing(card.id)
          }}
        >
          ↩ {backlinkCount}
        </span>
      )}

      {collapsed ? (
        <div className="cardbox-card-collapsed-title">
          {firstLineTitle(card.md) || <span style={{ color: '#bdbdc8' }}>(空白卡片)</span>}
        </div>
      ) : isEditing ? (
        <Suspense fallback={<div className="cardbox-card-body">{card.md}</div>}>
          <CardEditor card={card} />
        </Suspense>
      ) : (
        <>
          {visibleTags.length > 0 && (
            <div className="cardbox-card-tags">
              {visibleTags.map((t) => (
                <span
                  key={t}
                  className="cardbox-tag-chip"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onTagClick(t)}
                >
                  #{t}
                </span>
              ))}
              {moreTags > 0 && <span className="cardbox-tag-more">+{moreTags}</span>}
            </div>
          )}
          <div className="cardbox-card-body">
            {card.md.length > 0 ? <MarkdownView md={card.md} /> : null}
          </div>
        </>
      )}
      {/* 拉連線移到 toolbar 右側按鈕,移除右上角獨立 handle */}
      {/* 8 向 resize handles:四邊 + 四角(collapsed 時隱藏) */}
      {!collapsed &&
        (['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as ResizeDir[]).map((dir) => (
          <div
            key={dir}
            className={`cardbox-resize-edge cardbox-resize-${dir}`}
            style={{ cursor: cursorFor(dir) }}
            onPointerDown={makeResizeDown(dir)}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeUp}
            onPointerCancel={onResizeUp}
          />
        ))}
    </div>
  )
}

export const CardView = memo(CardViewImpl)
