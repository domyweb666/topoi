import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Transforms } from 'slate'
import type { Descendant, Point } from 'slate'
import { Editable, ReactEditor, Slate } from 'slate-react'
import type { RenderElementProps } from 'slate-react'
import type { Card } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { mdToSlate } from '../markdown'
import { useImeGuard } from '../ime'
import { SlashMenu } from '../SlashMenu'
import { filterSlashItems, type SlashItem } from '../slashItems'
import { CardRefMenu } from '../CardRefMenu'
import { searchCardRef, type CardRefHit } from '../cardRefSearch'
import { ElementRenderer } from './renderElement'
import { RenderLeaf } from './renderLeaf'
import { createCardEditorSetup } from './createCardEditor'
import { applyCardRefHit as doApplyCardRefHit, applySlashItem as doApplySlashItem } from './SlashApply'
import { computeRefFilter, computeSlashFilter } from './menuFilter'
import { useEditorCheckpoint } from './useEditorCheckpoint'
import { BubbleMenu } from './BubbleMenu'
import { toggleMark } from './marks'
import { DragGhostPortal } from './DragGhostPortal'
import { BlockActionMenu } from './BlockActionMenu'
import { useCardScrollMemory } from './useCardScrollMemory'
import { useEditorAutoFit, useEditorAutoFocus, SPLIT_CARD_MAX_H } from './useEditorAutoFit'
import { useSplitPanes, scrollCaretWithinPane } from './useSplitLayout'
import { useVoiceInsert } from './useVoiceInsert'
import { useEditorFind } from './useEditorFind'
import { EditorFindBar } from './EditorFindBar'
import {
  handleListTab,
  handleToggleBackspace,
  handleToggleSummaryEnter,
} from './editorStructuralKeys'

export function CardEditor({ card }: { card: Card }) {
  // Slash menu state
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 })
  const [menuFilter, setMenuFilter] = useState('')
  const [menuActive, setMenuActive] = useState(0)
  const slashAnchorRef = useRef<Point | null>(null)

  // CardRefMenu(B5)state — `[[` typing 觸發
  // refAnchor 指向「第一個 [」前的位置,選定後從這裡到 cursor 全部刪掉換成 card-ref void
  const [refMenuOpen, setRefMenuOpen] = useState(false)
  const [refMenuPos, setRefMenuPos] = useState({ x: 0, y: 0 })
  const [refMenuQuery, setRefMenuQuery] = useState('')
  const [refMenuActive, setRefMenuActive] = useState(0)
  const refAnchorRef = useRef<Point | null>(null)

  // editor 只建一次(useState lazy init,identity 穩定);
  // plugin 要呼叫的 React state setter 每次 render 都新,由下面的 effect 用 setCallbacks 接上
  const [{ editor, setCallbacks }] = useState(createCardEditorSetup)

  const [value, setValue] = useState<Descendant[]>(() => mdToSlate(card.md))
  const ime = useImeGuard()

  // 連結 plugin 與 React state(放 useEffect 內,使用最新的 setter)
  useEffect(() => {
    setCallbacks({
      onSlashTyped: (slashPoint, domRect) => {
        slashAnchorRef.current = slashPoint
        const x = domRect ? domRect.left : 0
        const y = domRect ? domRect.bottom + 4 : 0
        setMenuPos({ x, y })
        setMenuFilter('')
        setMenuActive(0)
        setMenuOpen(true)
      },
      onWikilinkOpen: (anchor, domRect) => {
        refAnchorRef.current = anchor
        const x = domRect ? domRect.left : 0
        const y = domRect ? domRect.bottom + 4 : 0
        setRefMenuPos({ x, y })
        setRefMenuQuery('')
        setRefMenuActive(0)
        setRefMenuOpen(true)
      },
    })
  }, [setCallbacks])

  const closeMenu = useCallback(() => {
    setMenuOpen(false)
    slashAnchorRef.current = null
  }, [])

  const closeRefMenu = useCallback(() => {
    setRefMenuOpen(false)
    refAnchorRef.current = null
  }, [])

  const applyCardRefHit = useCallback(
    (hit: CardRefHit) => {
      const anchor = refAnchorRef.current
      if (!anchor) {
        closeRefMenu()
        return
      }
      doApplyCardRefHit(editor, anchor, hit.id)
      closeRefMenu()
    },
    [editor, closeRefMenu],
  )

  const applySlashItem = useCallback(
    (item: SlashItem) => {
      const slash = slashAnchorRef.current
      if (!slash) {
        closeMenu()
        return
      }
      doApplySlashItem(editor, slash, item)
      closeMenu()
    },
    [editor, closeMenu],
  )

  // useLayoutEffect 同步:消費者(checkpoint timer / unmount flush)都在 commit 後才讀,
  // 而且這樣只會收到「真的 commit 過」的 value,不會存到被丟棄的 render
  const valueRef = useRef(value)
  useLayoutEffect(() => {
    valueRef.current = value
  }, [value])

  // 儲存策略(5 秒 checkpoint / unmount flush / 關窗 flush)抽在 useEditorCheckpoint
  const { markDirty, flushIfDirty } = useEditorCheckpoint(card.id, valueRef, ime)

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onChange = useCallback(
    (newValue: Descendant[]) => {
      setValue(newValue)
      markDirty()
      if (menuOpen) {
        const slash = slashAnchorRef.current
        const r = slash ? computeSlashFilter(editor, slash) : { close: true as const }
        if ('close' in r) {
          closeMenu()
        } else {
          setMenuFilter(r.filter)
          setMenuActive(0)
        }
      }
      if (refMenuOpen) {
        const anchor = refAnchorRef.current
        const r = anchor ? computeRefFilter(editor, anchor) : { close: true as const }
        if ('close' in r) {
          closeRefMenu()
        } else {
          setRefMenuQuery(r.filter)
          setRefMenuActive(0)
        }
      }
    },
    [menuOpen, refMenuOpen, editor, markDirty, closeMenu, closeRefMenu],
  )

  // 有原文區 = 筆記卡,走三格版位(標題 / 筆記 / 原文,後兩格各自捲,見 useSplitLayout)。
  // 從 Slate 的 value 算而不是 card.md:剛用 /原文區 插進來的面板還沒過 checkpoint,
  // 讀 store 會慢一拍才換版位
  const sourceNode = value.find((n) => 'type' in n && n.type === 'source')
  const hasSource = sourceNode !== undefined
  const sourceCollapsed =
    sourceNode !== undefined && 'collapsed' in sourceNode && sourceNode.collapsed === true

  const wrapperRef = useRef<HTMLDivElement>(null)
  useCardScrollMemory(card.id, wrapperRef, hasSource)
  // 進編輯立即 place caret + 邊打字邊把卡高貼合內容(抽到 hook,見 useEditorAutoFit.ts)
  useEditorAutoFocus(editor)
  useEditorAutoFit(card.id, wrapperRef, hasSource ? SPLIT_CARD_MAX_H : undefined)
  useSplitPanes(card.id, wrapperRef, hasSource)
  useVoiceInsert(card.id, editor)

  const find = useEditorFind(value)

  // 點在內容下方的空白 padding(編輯器已不再 minHeight:100% 撐滿)→ 游標跳到文末,
  // 維持「點卡片任意處就能接著打字」的手感。點在文字上時 target 是文字節點,不攔。
  const onWrapperPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation()
      if (e.target === wrapperRef.current) {
        try {
          ReactEditor.focus(editor)
          Transforms.select(editor, Editor.end(editor, []))
        } catch {
          // ignore
        }
      }
    },
    [editor],
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // Slash menu 開著時:↑↓ Enter Esc 給 menu 處理
      if (menuOpen) {
        const items = filterSlashItems(menuFilter)
        if (e.key === 'Escape') {
          e.preventDefault()
          closeMenu()
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setMenuActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setMenuActive((i) => Math.max(0, i - 1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const item = items[menuActive]
          if (item) applySlashItem(item)
          return
        }
      }
      // CardRefMenu 開著時優先吃 ↑↓ Enter Esc
      if (refMenuOpen) {
        const items = searchCardRef(refMenuQuery, 8)
        if (e.key === 'Escape') {
          e.preventDefault()
          closeRefMenu()
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setRefMenuActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setRefMenuActive((i) => Math.max(0, i - 1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const hit = items[refMenuActive]
          if (hit) applyCardRefHit(hit)
          return
        }
      }

      // !altKey:歐洲鍵盤 AltGr = Ctrl+Alt,組合出的字元不能被當快捷鍵吞掉
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        useEditingStore.getState().setEditing(null)
        return
      }
      // Cmd+S / Ctrl+S:擋掉瀏覽器存頁面,改成立即 flush 編輯內容
      if (mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault()
        flushIfDirty()
        return
      }
      // Cmd+F / Ctrl+F:卡內搜尋
      if (mod && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        find.openFind()
        return
      }
      // Cmd/Ctrl+B、I:粗體 / 斜體(快捷鍵表宣傳了卻一直沒接線,2026-07-17 補)
      if (mod && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault()
        toggleMark(editor, 'bold')
        return
      }
      if (mod && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault()
        toggleMark(editor, 'italic')
        return
      }
      if (e.key === 'Backspace') {
        if (handleToggleBackspace(editor)) {
          e.preventDefault()
          return
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        if (handleToggleSummaryEnter(editor)) {
          e.preventDefault()
          return
        }
      }
      if (e.key === 'Tab') {
        if (handleListTab(editor, e.shiftKey)) {
          e.preventDefault()
        }
      }
    },
    [
      editor,
      menuOpen,
      menuFilter,
      menuActive,
      applySlashItem,
      closeMenu,
      refMenuOpen,
      refMenuQuery,
      refMenuActive,
      applyCardRefHit,
      closeRefMenu,
      flushIfDirty,
      find,
    ],
  )

  // 為什麼 useCallback:Slate 內部 ElementComponent 是 memo;
  // 如果這個 prop 每次 render 換新 function,memo 等於失效,所有 element 都會重 render。
  // 這是打字延遲的主要來源之一。
  const renderElement = useCallback(
    (props: RenderElementProps) => <ElementRenderer editor={editor} {...props} />,
    [editor],
  )

  return (
    <div
      ref={wrapperRef}
      data-card-editor
      className={
        'cardbox-card-body cardbox-card-editor' +
        (hasSource ? ' is-split' : '') +
        (sourceCollapsed ? ' is-source-collapsed' : '')
      }
      style={{
        width: '100%',
        height: '100%',
        // 自動高度:不捲動,卡片隨內容長高(Heptabase 模式),不冒右側捲軸。
        // 手動高度(使用者拉過上下把手):尊重使用者設的高度,內容超出時卡內可捲動。
        // 筆記卡外框本身不捲:捲的是裡面的第二格(筆記)與第三格(原文)
        overflow: !hasSource && card.metadata.manualHeight ? 'auto' : 'hidden',
        position: 'relative',
        // 畫布容器是 touch-action:none(自寫手勢),編輯器內要放行單指直向捲動,
        // 不然觸控螢幕使用者在長卡片裡無法用手指捲(2026-07-17)
        touchAction: 'pan-y',
      }}
      onPointerDown={onWrapperPointerDown}
      onKeyDown={onKeyDown}
    >
      <Slate editor={editor} initialValue={value} onChange={onChange}>
        <Editable
          autoFocus
          placeholder="開始寫…"
          renderElement={renderElement}
          renderLeaf={RenderLeaf}
          decorate={find.decorate}
          scrollSelectionIntoView={hasSource ? scrollCaretWithinPane : undefined}
          // 第二格自己捲:白板的滾輪處理只會捲標了 data-scroll-region 的框
          data-scroll-region={hasSource ? '' : undefined}
          onCompositionStart={ime.handlers.onCompositionStart}
          onCompositionEnd={ime.handlers.onCompositionEnd}
          style={{
            outline: 'none',
            width: '100%',
            // 不再 minHeight:100% 撐滿容器 — auto-fit 量的是純內容高,撐滿會讓高度無法縮小。
            // 點下方空白由 wrapper 的 onWrapperPointerDown 接手 focus。
          }}
        />
        <BubbleMenu />
      </Slate>
      <DragGhostPortal />
      <BlockActionMenu editor={editor} />
      {find.open && (
        <EditorFindBar
          query={find.query}
          onQueryChange={find.setQuery}
          matchCount={find.matches.length}
          activeIndex={find.activeIndex}
          onNext={find.next}
          onPrev={find.prev}
          onClose={find.closeFind}
        />
      )}
      {menuOpen && (
        <SlashMenu
          pos={menuPos}
          filter={menuFilter}
          active={menuActive}
          onHover={setMenuActive}
          onPick={applySlashItem}
        />
      )}
      {refMenuOpen && (
        <CardRefMenu
          pos={refMenuPos}
          query={refMenuQuery}
          active={refMenuActive}
          onHover={setRefMenuActive}
          onPick={applyCardRefHit}
        />
      )}
    </div>
  )
}

export default CardEditor
