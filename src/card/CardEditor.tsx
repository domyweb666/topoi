import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  Editor,
  Element as SlateElement,
  Path,
  Range,
  Text,
  Transforms,
  createEditor,
} from 'slate'
import type { Descendant, Point } from 'slate'
import {
  Editable,
  Slate,
  withReact,
  type RenderElementProps,
  type RenderLeafProps,
} from 'slate-react'
import { withHistory } from 'slate-history'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { mdToSlate, slateToMd } from './markdown'
import type { ListItemElement } from './markdown'
import { withMarkdownShortcuts } from './markdownShortcuts'
import { useImeGuard } from './ime'
import { SlashMenu, filterSlashItems, type SlashItem } from './SlashMenu'

const MAX_INDENT = 4

const SAVE_DEBOUNCE_MS = 500

// Slate 區塊渲染:讓 heading / list-item / quote / code-block 在編輯時就有真正的視覺
function renderElement({ attributes, children, element }: RenderElementProps) {
  switch (element.type) {
    case 'heading-1':
      return <h1 {...attributes}>{children}</h1>
    case 'heading-2':
      return <h2 {...attributes}>{children}</h2>
    case 'heading-3':
      return <h3 {...attributes}>{children}</h3>
    case 'list-item': {
      const indent = (element as ListItemElement).indent ?? 0
      return (
        <div
          className="cardbox-edit-li"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          {children}
        </div>
      )
    }
    case 'block-quote':
      return <blockquote {...attributes}>{children}</blockquote>
    case 'code-block':
      return (
        <pre {...attributes}>
          <code>{children}</code>
        </pre>
      )
    default:
      return <p {...attributes}>{children}</p>
  }
}

// Leaf 渲染:把 decorate 標出的 bold/italic/code 加上樣式
function renderLeaf({ attributes, children, leaf }: RenderLeafProps) {
  let rendered = children
  if (leaf.bold) rendered = <strong>{rendered}</strong>
  if (leaf.italic) rendered = <em>{rendered}</em>
  if (leaf.code) rendered = <code>{rendered}</code>
  return <span {...attributes}>{rendered}</span>
}

export function CardEditor({ card }: { card: Card }) {
  // Slash menu state
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 })
  const [menuFilter, setMenuFilter] = useState('')
  const [menuActive, setMenuActive] = useState(0)
  const slashAnchorRef = useRef<Point | null>(null)

  // 用 ref 讓 plugin 內(useMemo 一次性建立)能呼叫到最新的 React state setter
  const slashCallbacksRef = useRef({
    onSlashTyped: (_p: Point, _domRect: DOMRect | null) => {},
  })

  const editor = useMemo(() => {
    const e = withMarkdownShortcuts(withHistory(withReact(createEditor())))
    const { insertText } = e
    e.insertText = (text) => {
      insertText(text)
      // / 觸發 slash menu(在任何 paragraph 都可)
      if (text === '/') {
        const sel = e.selection
        if (!sel) return
        // 取 / 的位置(剛剛插入,游標在 / 之後)
        const slashPoint: Point = {
          path: sel.anchor.path,
          offset: sel.anchor.offset - 1,
        }
        // 取游標的 DOM 位置(讓選單浮在 / 旁邊)
        let domRect: DOMRect | null = null
        try {
          const domSel = window.getSelection()
          if (domSel && domSel.rangeCount > 0) {
            domRect = domSel.getRangeAt(0).getBoundingClientRect()
          }
        } catch {
          // ignore
        }
        slashCallbacksRef.current.onSlashTyped(slashPoint, domRect)
      }
    }
    return e
  }, [])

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
  }, [])

  const closeMenu = useCallback(() => {
    setMenuOpen(false)
    slashAnchorRef.current = null
  }, [])

  // 套用 slash 選的項目:刪除 /filter 字、設 block 類型
  const applySlashItem = useCallback(
    (item: SlashItem) => {
      const slash = slashAnchorRef.current
      const sel = editor.selection
      if (!slash || !sel) {
        closeMenu()
        return
      }
      // 從 / 到目前游標的範圍 = / 加上 filter 字
      Transforms.select(editor, { anchor: slash, focus: sel.anchor })
      Transforms.delete(editor)
      Transforms.setNodes(
        editor,
        { type: item.type },
        { match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n) },
      )
      closeMenu()
    },
    [editor, closeMenu],
  )

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onChange = useCallback(
    (newValue: Descendant[]) => {
      setValue(newValue)
      if (!menuOpen) return
      const slash = slashAnchorRef.current
      const sel = editor.selection
      if (!slash || !sel || !Range.isCollapsed(sel)) {
        closeMenu()
        return
      }
      // 游標跑到別的 path 或在 / 之前 → 關
      if (!Path.equals(slash.path, sel.anchor.path) || sel.anchor.offset <= slash.offset) {
        closeMenu()
        return
      }
      // filter = / 之後到游標之間的文字
      const node = Editor.node(editor, slash.path)[0]
      if (!Text.isText(node)) {
        closeMenu()
        return
      }
      const filterText = node.text.slice(slash.offset + 1, sel.anchor.offset)
      // 空白 / 換行 → 取消(回到正常輸入)
      if (filterText.includes(' ') || filterText.includes('\n')) {
        closeMenu()
        return
      }
      setMenuFilter(filterText)
      setMenuActive(0)
    },
    [menuOpen, editor, closeMenu],
  )

  const valueRef = useRef(value)
  valueRef.current = value

  // 防抖儲存(IME 組字中跳過,等 compositionend 後再存)
  useEffect(() => {
    const handle = setTimeout(() => {
      if (ime.isComposing()) return
      const md = slateToMd(value)
      const current = useCardStore.getState().cards.get(card.id)
      if (current && current.md !== md) {
        useCardStore.getState().updateMd(card.id, md)
      }
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [value, card.id, ime])

  // 退出編輯 unmount 時最後 flush
  useEffect(() => {
    return () => {
      if (ime.isComposing()) return
      const md = slateToMd(valueRef.current)
      const current = useCardStore.getState().cards.get(card.id)
      if (current && current.md !== md) {
        useCardStore.getState().updateMd(card.id, md)
      }
    }
  }, [card.id, ime])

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

      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        useEditingStore.getState().setEditing(null)
        return
      }
      if (e.key === 'Tab') {
        const [match] = Editor.nodes(editor, {
          match: (n) => SlateElement.isElement(n) && n.type === 'list-item',
        })
        if (!match) return
        e.preventDefault()
        const block = match[0] as ListItemElement
        const current = block.indent ?? 0
        const next = e.shiftKey
          ? Math.max(0, current - 1)
          : Math.min(MAX_INDENT, current + 1)
        if (next !== current) {
          Transforms.setNodes(editor, { indent: next }, { match: (n) => n === block })
        }
      }
    },
    [editor, menuOpen, menuFilter, menuActive, applySlashItem, closeMenu],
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
          renderElement={renderElement}
          renderLeaf={renderLeaf}
          onCompositionStart={ime.handlers.onCompositionStart}
          onCompositionEnd={ime.handlers.onCompositionEnd}
          style={{
            outline: 'none',
            width: '100%',
            minHeight: '100%',
          }}
        />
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
    </div>
  )
}
