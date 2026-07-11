import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Transforms } from 'slate'
import type { Descendant, Point } from 'slate'
import { Editable, ReactEditor, Slate } from 'slate-react'
import type { RenderElementProps } from 'slate-react'
import type { Card } from '../../store/cardStore'
import { registerActiveEditorFlush, unregisterActiveEditorFlush, useEditingStore } from '../../store/editingStore'
import { useSaveStateStore } from '../../store/saveStateStore'
import { mdToSlate, slateToMd } from '../markdown'
import { useImeGuard } from '../ime'
import { SlashMenu, filterSlashItems, type SlashItem } from '../SlashMenu'
import { CardRefMenu, searchCardRef, type CardRefHit } from '../CardRefMenu'
import { ElementRenderer } from './renderElement'
import { renderLeaf } from './renderLeaf'
import { createCardEditor, type SlashCallbacks } from './createCardEditor'
import { applyCardRefHit as doApplyCardRefHit, applySlashItem as doApplySlashItem } from './SlashApply'
import { computeRefFilter, computeSlashFilter } from './menuFilter'
import { writeAndSyncWikilinks } from './wikilinkSync'
import { BubbleMenu } from './BubbleMenu'
import { DragGhostPortal } from './DragGhostPortal'
import { BlockActionMenu } from './BlockActionMenu'
import { useCardScrollMemory } from './useCardScrollMemory'
import { useEditorAutoFit, useEditorAutoFocus } from './useEditorAutoFit'
import { useEditorFind } from './useEditorFind'
import { EditorFindBar } from './EditorFindBar'
import {
  handleListTab,
  handleToggleBackspace,
  handleToggleSummaryEnter,
} from './editorStructuralKeys'

// 5 秒安全 checkpoint;blur / Esc / Ctrl+Enter / unmount 都會立即 flush
const CHECKPOINT_INTERVAL_MS = 5000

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

  // 用 ref 讓 plugin 內(useMemo 一次性建立)能呼叫到最新的 React state setter
  const slashCallbacksRef = useRef<SlashCallbacks>({
    onSlashTyped: () => {},
    onWikilinkOpen: () => {},
  })

  const editor = useMemo(() => createCardEditor(slashCallbacksRef), [])

  const [value, setValue] = useState<Descendant[]>(() => mdToSlate(card.md))
  const ime = useImeGuard()

  // 連結 plugin 與 React state(放 useEffect 內,使用最新的 setter)
  useEffect(() => {
    slashCallbacksRef.current.onSlashTyped = (slashPoint, domRect) => {
      slashAnchorRef.current = slashPoint
      const x = domRect ? domRect.left : 0
      const y = domRect ? domRect.bottom + 4 : 0
      setMenuPos({ x, y })
      setMenuFilter('')
      setMenuActive(0)
      setMenuOpen(true)
    }
    slashCallbacksRef.current.onWikilinkOpen = (anchor, domRect) => {
      refAnchorRef.current = anchor
      const x = domRect ? domRect.left : 0
      const y = domRect ? domRect.bottom + 4 : 0
      setRefMenuPos({ x, y })
      setRefMenuQuery('')
      setRefMenuActive(0)
      setRefMenuOpen(true)
    }
  }, [])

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

  // dirty 旗標:onChange 設 true,save 後設 false;checkpoint 只在 dirty 時才寫
  const dirtyRef = useRef(false)
  const valueRef = useRef(value)
  valueRef.current = value

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onChange = useCallback(
    (newValue: Descendant[]) => {
      setValue(newValue)
      if (!dirtyRef.current) {
        dirtyRef.current = true
        useSaveStateStore.getState().setDirty()
      }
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
    [menuOpen, refMenuOpen, editor, closeMenu, closeRefMenu],
  )

  // 儲存策略:不在 onChange 每次跑 serialize / Zustand 寫入;
  // 改成「離開編輯 / 5 秒安全 checkpoint」才 flush。
  // IME 組字中跳過,等 compositionend 才存。
  const saveMd = useCallback(
    (md: string) => writeAndSyncWikilinks(card.id, md),
    [card.id],
  )

  const flushIfDirty = useCallback(() => {
    if (!dirtyRef.current) return
    if (ime.isComposing()) return
    saveMd(slateToMd(valueRef.current))
    dirtyRef.current = false
    useSaveStateStore.getState().setSaved()
  }, [ime, saveMd])

  useEffect(() => {
    const handle = window.setInterval(flushIfDirty, CHECKPOINT_INTERVAL_MS)
    // 關窗 flush(H5):closeGuard 靠這個把還沒過 checkpoint 的 Slate 內容逼進 store
    registerActiveEditorFlush(flushIfDirty)
    return () => {
      unregisterActiveEditorFlush(flushIfDirty)
      window.clearInterval(handle)
      // unmount(退編輯)立即 flush;IME 組字中的話,放棄(下次進編輯前 onChange 還會再標 dirty)
      if (dirtyRef.current && !ime.isComposing()) {
        saveMd(slateToMd(valueRef.current))
        dirtyRef.current = false
      }
      useSaveStateStore.getState().reset()
    }
  }, [flushIfDirty, ime, saveMd])

  const wrapperRef = useRef<HTMLDivElement>(null)
  useCardScrollMemory(card.id, wrapperRef)
  // 進編輯立即 place caret + 邊打字邊把卡高貼合內容(抽到 hook,見 useEditorAutoFit.ts)
  useEditorAutoFocus(editor)
  useEditorAutoFit(card.id, wrapperRef)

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

      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        useEditingStore.getState().setEditing(null)
        return
      }
      // Cmd+S / Ctrl+S:擋掉瀏覽器存頁面,改成立即 flush 編輯內容
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault()
        flushIfDirty()
        return
      }
      // Cmd+F / Ctrl+F:卡內搜尋
      if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        find.openFind()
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
      className="cardbox-card-body cardbox-card-editor"
      style={{
        width: '100%',
        height: '100%',
        // 自動高度:不捲動,卡片隨內容長高(Heptabase 模式),不冒右側捲軸。
        // 手動高度(使用者拉過上下把手):尊重使用者設的高度,內容超出時卡內可捲動。
        overflow: card.metadata['manualHeight'] ? 'auto' : 'hidden',
        position: 'relative',
      }}
      onPointerDown={onWrapperPointerDown}
      onKeyDown={onKeyDown}
    >
      <Slate editor={editor} initialValue={value} onChange={onChange}>
        <Editable
          autoFocus
          placeholder="開始寫…"
          renderElement={renderElement}
          renderLeaf={renderLeaf}
          decorate={find.decorate}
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
