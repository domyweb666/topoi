import { Suspense, lazy, memo, useEffect, useRef } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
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
import { noteStatus } from './noteStatus'
import { cardLayout } from './cardLayout'
import { SplitCardBody } from './SplitCardBody'
import { questionStats } from './questionSet'
import { DRAFT_PAPER } from './cardColors'
import { useCardKeyDown } from './useCardKeyboard'
import { useNewCardFlash } from './newCardFlash'
import { useCameraStore } from '../store/cameraStore'
import { SNAPSHOT_ZOOM_MAX } from '../canvas/snapshotPolicy'
import { useCollapseAnimation } from './useCollapseAnimation'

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
  // 筆記卡(原文區是第三格)、問題集卡(問題模組是第三格)、標題帶卡(第一行是 H1,沒有第三格)
  // 都走三格版位,跟編輯中長一樣;只有第一行不是標題的卡平鋪
  if (cardLayout(card) !== 'flat') return <SplitCardBody card={card} />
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
  // 全螢幕開啟時,FullscreenCard 自己掛一個 Slate editor;任何全螢幕卡開著,
  // inline 編輯器一律不 mount(H8:只擋「同一張卡」的話,全螢幕中點 card-ref chip
  // 把 editing 切到別張卡,還是會在 overlay 底下開出第二個 Slate)。
  // 「全域單一編輯器」做成結構保證,不靠呼叫端自律。
  const isEditing = isEditingRaw && fullscreenCardId === null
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
  // 剛建出來的卡彈一下進場(newCardFlash),動畫跑完就 done
  const isNew = useNewCardFlash((s) => s.ids.has(card.id))

  // tag 篩選:不為 null 時,本卡若沒此 tag 就淡化(tag 不再顯示在卡面上,
  // 2026-07-06 多米要求 tag 只在卡片資訊看得到;但白板篩選仍需要知道本卡有哪些 tag)
  const tagFilter = useUiStore((s) => s.tagFilter)
  const tags = extractCardTags(card)
  const dimmed = tagFilter !== null && !tags.includes(tagFilter)

  // 筆記卡完成度:草稿的紙面灰一點 + 虛線框 + 「草稿」小字;三區填滿的就是乾淨白紙。
  // 跟遠景 canvas 用同一支 noteStatus / 同一個 DRAFT_PAPER,拉遠拉近看到的是同一張卡
  const status = noteStatus(card.md)
  // 問題集卡在白板上要一眼認得出來:它是主軸,其它卡是支鏈(2026-10-31 多米)
  const questions = questionStats(card.md)
  // metadata.color → 整張卡背景色(對齊 Heptabase 視覺)
  const colorAccent = card.metadata.color ?? null
  const cardBg = colorAccent
    ? `color-mix(in srgb, ${colorAccent} 22%, white)`
    : status === 'draft'
      ? DRAFT_PAPER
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

  // zoom 接近中景才允許烤快照(高 zoom 不顯示快照)。boolean selector 只在跨門檻時 re-render
  const snapZoomActive = useCameraStore((s) => s.zoom < SNAPSHOT_ZOOM_MAX)

  useCardSnapshot({
    cardId: card.id,
    updatedAt: card.updatedAt,
    color: colorAccent,
    collapsed,
    isEditing,
    dimmed,
    width: placement.width,
    height: placement.height,
    zoomActive: snapZoomActive,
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

  // 鍵盤路:Tab 停在卡上 → Enter 進編輯 / Space 選取 / → ← 進工具列(cardKeyboard.ts)
  const rootRef = useRef<HTMLDivElement>(null)
  const onKeyDown = useCardKeyDown(card.id, rootRef, collapsed, isEditing)

  // Esc 退出編輯後 Slate 卸載,焦點會掉到 body;把它接回卡片,鍵盤使用者才不用從頭 Tab。
  // 只在焦點真的掉空時接,滑鼠點空白退出的情況 activeElement 不是 body(是畫布容器),不搶。
  const wasEditing = useRef(isEditing)
  useEffect(() => {
    if (wasEditing.current && !isEditing && document.activeElement === document.body) {
      rootRef.current?.focus({ preventScroll: true })
    }
    wasEditing.current = isEditing
  }, [isEditing])

  // collapsed 時鎖卡高 = 36px;展開恢復 placement.height
  const renderHeight = collapsed ? COLLAPSED_HEIGHT : placement.height
  // 摺疊 / 展開那一下的高度動畫(F3)
  useCollapseAnimation(rootRef, collapsed, renderHeight)

  return (
    <div
      ref={rootRef}
      data-card={card.id}
      // 編輯中焦點在 Slate 裡,卡片根不再是 Tab 停點
      tabIndex={isEditing ? -1 : 0}
      aria-label={firstLineTitle(card.md) || '空白卡片'}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-editing={isEditing ? 'true' : 'false'}
      data-note-status={status ?? undefined}
      data-qa={questions.total > 0 ? 'true' : undefined}
      // 標題帶卡(空白卡片等第一行是 H1 的卡):工具列跟標題合成一塊色帶,同筆記卡
      data-titled={cardLayout(card) === 'titled' ? 'true' : undefined}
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
          ? '3px solid #8b5a71'
          : isEditing
            ? '2px solid #8b5a71'
            : isSelected
              ? '2px solid #8b5a71'
              // 不寫 'none':留給 theme-apple.css 的全域 :focus-visible 畫鍵盤焦點框
              : undefined,
        // 選取 / 編輯中的框往內貼 1px、蓋住卡片自己的邊框:之前選取時外推 2px、編輯中貼在
        // 邊框外面,框跟卡之間夾著一圈 1px 邊框(草稿卡還是虛線),看起來像裂了一條縫
        // (多米 2026-11-01 回報)。拉線落點那圈 3px 是另一種提示,維持外推
        outlineOffset: isLinkDropTarget ? '3px' : isEditing || isSelected ? '-1px' : undefined,
        borderColor: importance.borderColor,
        borderWidth: importance.borderWidth,
        background: cardBg,
        // 給 CSS 讀:toggle(原文區)自己捲動時,sticky 的 summary 要有跟卡片同色的底,
        // 不然底下滾過去的字會透出來
        ['--card-bg' as string]: cardBg,
        // 原文格高度每張卡各自記(metadata.sourcePaneH);沒記過的卡不設,
        // 讓 CSS 往上找 :root 的全域預設
        ['--cb-source-h' as string]:
          typeof card.metadata.sourcePaneH === 'number' ? `${card.metadata.sourcePaneH}px` : undefined,
      } as CSSProperties}
      className={
        'cardbox-card' +
        (dimmed ? ' is-tag-dimmed' : '') +
        (isSelected || isEditing ? ' is-lifted' : '') +
        (isDragging ? ' is-dragging' : '') +
        (isNew ? ' is-new' : '')
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onAnimationEnd={
        isNew
          ? (e) => {
              // 只認卡片自己的入場動畫;portal 進來的選單動畫也會冒泡到這裡
              if (e.target === e.currentTarget) useNewCardFlash.getState().done(card.id)
            }
          : undefined
      }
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
      {!isEditing && !collapsed && status === 'draft' && questions.total === 0 && (
        <span className="cardbox-draft-badge">草稿</span>
      )}
      {!isEditing && !collapsed && questions.total > 0 && (
        <span
          className="cardbox-question-badge"
          title={`${questions.total} 個問題,${questions.answered} 個已經有卡片回答`}
        >
          問題集 {questions.answered}/{questions.total}
        </span>
      )}
      {!isEditing && !collapsed && backlinkCount > 0 && (
        // button 而不是 span:鍵盤與 Narrator 才拿得到這顆
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-backlink-badge"
          title={`${backlinkCount} 張卡連到這裡`}
          aria-label={`${backlinkCount} 張卡連到這裡,開啟反向連結面板`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            useUiStore.getState().setSidebarOpen(true)
            useUiStore.getState().setSidebarTab('backlinks')
            useEditingStore.getState().setEditing(card.id)
          }}
        >
          ↩ {backlinkCount}
        </button>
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
