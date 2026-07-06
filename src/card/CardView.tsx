import { Suspense, lazy, memo } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { Card, CardPlacement } from '../store/cardStore'
import { MarkdownView } from './MarkdownView'
import { getCardScroll } from './cardScrollMemory'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useUiStore } from '../store/uiStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useLinkStore } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useCardContextMenu } from './cardContextMenuStore'
import { CardHeaderToolbar } from './CardHeaderToolbar'
import { extractCardTags } from './tags'
import { cursorFor, type ResizeDir } from './resizeHandles'
import { EditorErrorBoundary } from './EditorErrorBoundary'
import { useCardDrag } from './useCardDrag'
import { useCardResize } from './useCardResize'
import { useCardSnapshot } from './useCardSnapshot'
import { firstLineTitle } from './firstLineTitle'

// collapsed 卡高(只夠塞一行標題)
const COLLAPSED_HEIGHT = 42

// 雙擊上/下 resize 把手:清掉「手動高度」、立刻把卡片高度貼回內容。
// body.scrollHeight 就算被 overflow:hidden 裁切也回報真實內容高,靜態卡與編輯中卡都適用;
// 加 16px 緩衝蓋掉 Chromium 對 contenteditable scrollHeight 的虛高(同 useEditorAutoFit)。
function resetToAutoHeight(cardId: string): void {
  useCardStore.getState().setMetadata(cardId, { manualHeight: false })
  const cardEl = document.querySelector<HTMLElement>(`[data-card="${cardId}"]`)
  const body = cardEl?.querySelector<HTMLElement>('.cardbox-card-body')
  const cur = useCardStore.getState().placements.get(cardId)
  if (!cardEl || !body || !cur) return
  const toolbarH = cardEl.querySelector<HTMLElement>('.cardbox-card-toolbar')?.offsetHeight ?? 0
  const newH = Math.max(80, Math.min(1200, toolbarH + body.scrollHeight + 16))
  useCardStore.getState().resizePlacement(cardId, cur.width, newH)
}

// Slate 編輯器 lazy load:第一次有人雙擊卡進編輯才下載
const CardEditor = lazy(() => import('./CardEditor').then((m) => ({ default: m.CardEditor })))

// 連線數 → 重要度。只用「外框粗細與深淺」做區分(中性灰階,無色彩干擾)
// (2026-07-06 曾試「輕外框 + 陰影」版,多米覺得原版比較好,改回)
type ImportanceTier = 'none' | 'low' | 'mid' | 'high'

function importanceTier(linkCount: number): ImportanceTier {
  if (linkCount === 0) return 'none'
  if (linkCount <= 2) return 'low'
  if (linkCount <= 5) return 'mid'
  return 'high'
}

// 重要度只用邊框表達,陰影由 .cardbox-card CSS 統一控制(才能 hover 抬升)
function importanceStyle(tier: ImportanceTier): { borderColor?: string; borderWidth?: string } {
  switch (tier) {
    case 'none':
      return { borderColor: undefined, borderWidth: undefined }
    case 'low':
      return { borderColor: '#c8c8d0', borderWidth: '1.5px' }
    case 'mid':
      return { borderColor: '#6b7280', borderWidth: '2px' }
    case 'high':
      return { borderColor: '#1f1f2a', borderWidth: '2.5px' }
  }
}

// 靜態預覽 body:非編輯狀態與「等 Slate chunk 載入中」的 Suspense fallback 共用,
// 兩邊畫面 100% 相同,進編輯的瞬間才不會跳
function StaticCardBody({ card }: { card: Card }) {
  const scroll = getCardScroll(card.id)
  return (
    <div className="cardbox-card-body">
      {card.md.length > 0 ? (
        // 方案 B:預覽不能捲,但用 translateY 把 MarkdownView 推上去,
        // 讓使用者看到剛才在編輯模式下捲到的那段
        <div
          style={{
            transform: `translateY(${-scroll}px)`,
            willChange: scroll > 0 ? 'transform' : undefined,
          }}
        >
          <MarkdownView md={card.md} />
        </div>
      ) : null}
    </div>
  )
}

function CardViewImpl({ card, placement }: { card: Card; placement: CardPlacement }) {
  const isSelected = useSelectionStore((s) => s.selectedIds.has(card.id))
  const isEditingRaw = useEditingStore((s) => s.editingCardId === card.id)
  const fullscreenCardId = useUiStore((s) => s.fullscreenCardId)
  // 全螢幕開啟時,FullscreenCard 自己掛一個 Slate editor;這張卡 inline 不再渲染 editor
  const isEditing = isEditingRaw && fullscreenCardId !== card.id
  const linkCount = useLinkStore((s) => s.countByCardId.get(card.id) ?? 0)
  const tier = importanceTier(linkCount)
  const importance = importanceStyle(tier)
  // 反向連結數 — O(1) 查衍生 Map
  const backlinkCount = useLinkStore((s) => s.inboundCountByCardId.get(card.id) ?? 0)

  // 拖線中且游標貼近本卡 → 高亮「放開就連到我」。沒在拖線時恆為 false,不觸發 re-render
  const isLinkDropTarget = useLinkDraft((s) => s.hoverTargetId === card.id)

  const collapsed = placement.collapsed === true

  // 互動順序 z-index:剛碰過的卡片比靜止卡高,確保重疊時在最上面。
  // bringToFront 在 useCardDrag.onPointerDown / resize / 進編輯時呼叫(下方各 hook 內處理)。
  // 這裡只訂閱自己的數值,其他卡互動時這個 selector 回傳值不變 → 不會觸發本卡 re-render。
  const touchOrder = useCardZOrderStore((s) => s.order.get(card.id) ?? 0)

  // tag 篩選:不為 null 時,本卡若沒此 tag 就淡化
  const tagFilter = useUiStore((s) => s.tagFilter)
  const tags = extractCardTags(card)
  const dimmed = tagFilter !== null && !tags.includes(tagFilter)
  // 卡面 chip(A4):只顯示前 3 個,其餘收成 +N;編輯 / 收合時不佔空間
  const visibleTags = tags.slice(0, 3)
  const moreTags = tags.length - visibleTags.length

  // metadata.color → 整張卡背景色(對齊 Heptabase 視覺)
  const colorAccent = (card.metadata['color'] as string | undefined) ?? null
  const cardBg = colorAccent
    ? `color-mix(in srgb, ${colorAccent} 22%, white)`
    : '#ffffff'

  const { isDragging, onPointerDown, onPointerMove, onPointerUp } = useCardDrag({
    cardId: card.id,
    placement,
    isEditing,
    collapsed,
  })

  const { isResizing, makeResizeDown, onResizeMove, onResizeUp } = useCardResize(
    card.id,
    placement,
  )

  useCardSnapshot({
    cardId: card.id,
    updatedAt: card.updatedAt,
    color: colorAccent,
    collapsed,
    isEditing,
    dimmed,
    width: placement.width,
    height: placement.height,
  })

  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (collapsed) {
      useCardStore.getState().setCollapsed(card.id, false)
      return
    }
    // 單擊已進編輯(useCardDrag);已在編輯時不重設,否則會清掉 enterPoint
    // 讓「游標落在點擊處」失效。這裡只兜住 toolbar 空白處雙擊這類漏網路徑。
    if (!isEditing) {
      useEditingStore.getState().setEditing(card.id)
    }
  }

  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    useCardContextMenu.getState().open(card.id, e.clientX, e.clientY)
  }

  // collapsed 時鎖卡高 = 36px;展開恢復 placement.height
  const renderHeight = collapsed ? COLLAPSED_HEIGHT : placement.height

  return (
    <div
      data-card={card.id}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-editing={isEditing ? 'true' : 'false'}
      style={{
        position: 'absolute',
        left: placement.x,
        top: placement.y,
        width: placement.width,
        height: renderHeight,
        // z-index 階層:editing(2000) > dragging/resizing(1000) > touchOrder(動態,> 0)> 0
        // touchOrder 從 1 開始遞增,所以剛動過的卡都會比沒動過的卡高
        zIndex: isEditing
          ? 2000
          : isDragging || isResizing
            ? 1000
            : touchOrder,
        cursor: isEditing ? 'text' : isDragging ? 'grabbing' : undefined,
        outline: isLinkDropTarget
          ? '3px solid #1f8a5b'
          : isEditing
            ? '2px solid #1f8a5b'
            : isSelected
              ? '2px solid #1f8a5b'
              : 'none',
        outlineOffset: isLinkDropTarget
          ? '3px'
          : isSelected && !isEditing
            ? '2px'
            : undefined,
        borderColor: importance.borderColor,
        borderWidth: importance.borderWidth,
        background: cardBg,
      }}
      className={'cardbox-card' + (dimmed ? ' is-tag-dimmed' : '')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {/* 頂部工具列(hover 才出現),編輯時不顯示避免遮擋輸入 */}
      <CardHeaderToolbar
        cardId={card.id}
        placement={placement}
        centerSlot={
          collapsed ? (
            <div className="cardbox-card-collapsed-title">
              {firstLineTitle(card.md) || (
                <span style={{ color: 'var(--hb-text-muted)' }}>(空白卡片)</span>
              )}
            </div>
          ) : null
        }
      />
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

      {!isEditing && !collapsed && visibleTags.length > 0 && (
        <div className="cardbox-card-tags">
          {visibleTags.map((t) => (
            <span
              key={t}
              className="cardbox-tag-chip"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                useUiStore.getState().setSelectedTag(t)
              }}
            >
              #{t}
            </span>
          ))}
          {moreTags > 0 && <span className="cardbox-tag-more">+{moreTags}</span>}
        </div>
      )}

      {collapsed ? null : isEditing ? (
        <EditorErrorBoundary cardId={card.id}>
          {/* fallback 用跟預覽一模一樣的渲染:等 Slate chunk 的空檔畫面不變,
              不再閃 raw markdown 符號 */}
          <Suspense fallback={<StaticCardBody card={card} />}>
            <CardEditor card={card} />
          </Suspense>
        </EditorErrorBoundary>
      ) : (
        <StaticCardBody card={card} />
      )}
      {/* 8 向 resize:左右(e/w)只調寬度、高度仍自動貼合;
          上下 / 四角(含 n/s)一拉就進「手動高度」模式,卡片記住這高度、auto-fit 讓位。
          雙擊上/下把手 → 清掉手動高度,回到自動貼合內容(useCardResize / useEditorAutoFit)。 */}
      {!collapsed &&
        (['e', 'w', 'n', 's', 'ne', 'nw', 'se', 'sw'] as ResizeDir[]).map((dir) => (
          <div
            key={dir}
            className={`cardbox-resize-edge cardbox-resize-${dir}`}
            style={{ cursor: cursorFor(dir) }}
            onPointerDown={makeResizeDown(dir)}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeUp}
            onPointerCancel={onResizeUp}
            onDoubleClick={
              dir === 'n' || dir === 's'
                ? (e) => {
                    e.stopPropagation()
                    resetToAutoHeight(card.id)
                  }
                : undefined
            }
          />
        ))}
    </div>
  )
}

// 對外只收 cardId,內部自己訂閱 card / placement。這層 memo 對父層而言 cardId 是 string,
// 拿到一樣的 cardId 就 bail out → 父層(InfiniteCanvas)即使因為其他卡 placement 變動
// 而 re-render,這層 wrapper 也不會 re-render。實際資料訂閱由 Zustand selector 處理:
// 只有被訂閱的 card 或 placement ref 真的變,wrapper 才會重畫,CardViewImpl 才會被叫。
function CardViewWrapper({ cardId }: { cardId: string }) {
  const card = useCardStore((s) => s.cards.get(cardId))
  const placement = useCardStore((s) => s.placements.get(cardId))
  if (!card || !placement) return null
  return <CardViewImpl card={card} placement={placement} />
}

export const CardView = memo(CardViewWrapper)
