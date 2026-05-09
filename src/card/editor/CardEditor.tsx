import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Element as SlateElement, Transforms } from 'slate'
import type { Descendant, Point } from 'slate'
import { Editable, Slate } from 'slate-react'
import type { Card } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { mdToSlate, slateToMd } from '../markdown'
import type {
  ListItemElement,
  NumberedListItemElement,
  TodoItemElement,
} from '../markdown'
import { useImeGuard } from '../ime'
import { SlashMenu, filterSlashItems, type SlashItem } from '../SlashMenu'
import { CardRefMenu, searchCardRef, type CardRefHit } from '../CardRefMenu'
import { renderElementInner } from './renderElement'
import { renderLeaf } from './renderLeaf'
import { DraggableBlock } from './DraggableBlock'
import { createCardEditor, type SlashCallbacks } from './createCardEditor'
import { applyCardRefHit as doApplyCardRefHit, applySlashItem as doApplySlashItem } from './SlashApply'
import { computeRefFilter, computeSlashFilter } from './menuFilter'
import { writeAndSyncWikilinks } from './wikilinkSync'
import { BubbleMenu } from './BubbleMenu'

const MAX_INDENT = 4
const SAVE_DEBOUNCE_MS = 500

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

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onChange = useCallback(
    (newValue: Descendant[]) => {
      setValue(newValue)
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

  const valueRef = useRef(value)
  valueRef.current = value

  // 防抖儲存(IME 組字中跳過,等 compositionend 後再存)
  const saveMd = useCallback(
    (md: string) => writeAndSyncWikilinks(card.id, md),
    [card.id],
  )

  useEffect(() => {
    const handle = setTimeout(() => {
      if (ime.isComposing()) return
      saveMd(slateToMd(value))
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [value, ime, saveMd])

  // 退出編輯 unmount 時最後 flush
  useEffect(() => {
    return () => {
      if (ime.isComposing()) return
      saveMd(slateToMd(valueRef.current))
    }
  }, [ime, saveMd])

  const stopPropagation = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
  }, [])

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
      if (e.key === 'Tab') {
        const [match] = Editor.nodes(editor, {
          match: (n) =>
            SlateElement.isElement(n) &&
            (n.type === 'list-item' ||
              n.type === 'numbered-list-item' ||
              n.type === 'todo-item'),
        })
        if (!match) return
        e.preventDefault()
        const block = match[0] as
          | ListItemElement
          | NumberedListItemElement
          | TodoItemElement
        const current = block.indent ?? 0
        const next = e.shiftKey
          ? Math.max(0, current - 1)
          : Math.min(MAX_INDENT, current + 1)
        if (next !== current) {
          Transforms.setNodes(editor, { indent: next }, { match: (n) => n === block })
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
    ],
  )

  const wrapperRef = useRef<HTMLDivElement>(null)

  return (
    <div
      ref={wrapperRef}
      data-card-editor
      className="cardbox-card-body cardbox-card-editor"
      style={{
        width: '100%',
        height: '100%',
        overflow: 'auto',
        position: 'relative',
      }}
      onPointerDown={stopPropagation}
      onKeyDown={onKeyDown}
    >
      <Slate editor={editor} initialValue={value} onChange={onChange}>
        <Editable
          autoFocus
          placeholder="開始寫…"
          renderElement={(props) => (
            <DraggableBlock editor={editor} element={props.element}>
              {renderElementInner(editor, props)}
            </DraggableBlock>
          )}
          renderLeaf={renderLeaf}
          onCompositionStart={ime.handlers.onCompositionStart}
          onCompositionEnd={ime.handlers.onCompositionEnd}
          style={{
            outline: 'none',
            width: '100%',
            minHeight: '100%',
          }}
        />
        <BubbleMenu />
      </Slate>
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
