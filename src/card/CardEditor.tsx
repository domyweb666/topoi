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
  ReactEditor,
  Slate,
  withReact,
  type RenderElementProps,
  type RenderLeafProps,
} from 'slate-react'
import { withHistory } from 'slate-history'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import {
  computeNumberedIndex,
  extractWikilinkTargets,
  mdToSlate,
  slateToMd,
} from './markdown'
import type {
  CardRefElement,
  CardboxElement,
  ListItemElement,
  NumberedListItemElement,
  TableElement,
  TodoItemElement,
} from './markdown'
import { TableView } from './TableView'
import { CardRefChip } from './CardRefChip'
import { withMarkdownShortcuts } from './markdownShortcuts'
import { useImeGuard } from './ime'
import { SlashMenu, filterSlashItems, type SlashItem } from './SlashMenu'
import { CardRefMenu, searchCardRef, type CardRefHit } from './CardRefMenu'
import { replaceWikilinks } from '../link/linkStore'
import {
  DRAG_THRESHOLD,
  dropTargetAtPoint,
  isImeComposing,
  useBlockDnd,
} from './blockDnd'

const MAX_INDENT = 4

const SAVE_DEBOUNCE_MS = 500

// 純 element 視覺(不含 DnD wrapper)— heading / list-item / numbered / quote / code / paragraph
// 為什麼要傳 editor:numbered-list-item 序號是「同卡內前面連續同 indent 數第幾個」,
// 必須讀 editor.children 重算,沒法從 element 自己得到。
function renderElementInner(
  editor: Editor,
  { attributes, children, element }: RenderElementProps,
) {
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
    case 'todo-item': {
      const todo = element as TodoItemElement
      const indent = todo.indent ?? 0
      const onCheckboxChange = () => {
        try {
          const path = ReactEditor.findPath(editor, element)
          Transforms.setNodes(editor, { checked: !todo.checked }, { at: path })
        } catch {
          // findPath 偶爾在 unmount 期間失敗,忽略
        }
      }
      return (
        <div
          className={`cardbox-edit-li cardbox-edit-todo${todo.checked ? ' is-checked' : ''}`}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-todo-checkbox">
            <input
              type="checkbox"
              checked={todo.checked}
              onChange={onCheckboxChange}
              // 禁止點擊冒泡到 wrap 觸發拖曳 / 進入編輯
              onMouseDown={(e) => e.preventDefault()}
            />
          </span>
          {children}
        </div>
      )
    }
    case 'numbered-list-item': {
      const indent = (element as NumberedListItemElement).indent ?? 0
      let n = 1
      try {
        const path = ReactEditor.findPath(editor, element)
        if (path.length === 1) {
          n = computeNumberedIndex(editor.children as readonly CardboxElement[], path[0])
        }
      } catch {
        // findPath 在 element unmount 期間偶爾會丟,fallback 到 1
      }
      return (
        <div
          className="cardbox-edit-li cardbox-edit-numbered"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-numbered-marker">
            {n}.
          </span>
          {children}
        </div>
      )
    }
    case 'table':
      return (
        <TableVoid
          editor={editor}
          element={element as TableElement}
          attributes={attributes}
        >
          {children}
        </TableVoid>
      )
    case 'card-ref': {
      // inline void:外層 span 帶 attributes(Slate 要求),
      // 內層 chip 用 contentEditable={false} 避免被當成可編輯文字
      const ref = element as CardRefElement
      return (
        <span {...attributes} className="cardbox-card-ref-wrap">
          <span contentEditable={false}>
            <CardRefChip targetId={ref.targetId} />
          </span>
          {children}
        </span>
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

// Slate void block 的編輯介面:雙擊變 textarea,blur 寫回 raw
// 為什麼不用巢狀 cell?Slate 巢狀 + IME + selection 邊界太多坑;
// §5.2 也不准動 ime.ts。退化方案:cell 純文字、整塊一段 raw md。
function TableVoid({
  editor,
  element,
  attributes,
  children,
}: {
  editor: Editor
  element: TableElement
  attributes: RenderElementProps['attributes']
  children: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(element.raw)

  const commit = useCallback(() => {
    setEditing(false)
    if (draft === element.raw) return
    try {
      const path = ReactEditor.findPath(editor, element)
      Transforms.setNodes(editor, { raw: draft }, { at: path })
    } catch {
      // ignore
    }
  }, [draft, editor, element])

  return (
    <div {...attributes} className="cardbox-table-block">
      <div contentEditable={false} className="cardbox-table-shell">
        {editing ? (
          <textarea
            className="cardbox-table-edit"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              // Ctrl/Cmd+Enter 收工;Tab 直接讓 textarea 接管(輸入 \t)
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setDraft(element.raw)
                setEditing(false)
              }
            }}
          />
        ) : (
          <div onDoubleClick={() => setEditing(true)} title="雙擊編輯表格">
            <TableView raw={element.raw} />
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

// 拖曳 wrapper:接收頂層 block 的 pointerdown,過 threshold 才搶 capture 開始拖
// 為什麼包在 DOM 外層而不直接 hook 進 renderElementInner 的 attributes?
// Slate 的 attributes.ref 一定要綁在「同一個 DOM 節點」上,我們在外層加一層 div
// 並把 data-block-path 標在外層,dropTargetAtPoint 用它定位插入點。
function DraggableBlock({
  editor,
  element,
  children,
}: {
  editor: Editor
  element: SlateElement
  children: React.ReactNode
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    captured: boolean
  } | null>(null)

  // 此 block 的當前路徑(只取頂層 — list-item 透過 indent 縮排,不參與 DnD)
  let path: Path | null = null
  try {
    path = ReactEditor.findPath(editor, element)
  } catch {
    path = null
  }
  // 只有頂層 block(path.length === 1)才當拖曳目標
  const draggable = path !== null && path.length === 1

  const dndState = useBlockDnd()
  const isDragging =
    dndState.draggingPath !== null && path !== null && Path.equals(dndState.draggingPath, path)
  const dropHere =
    dndState.dropTarget !== null && path !== null && Path.equals(dndState.dropTarget.path, path)
      ? dndState.dropTarget.position
      : null

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggable || e.button !== 0) return
    // IME 組字中拒絕進入 dnd
    if (isImeComposing()) return
    // 只記錄起點,不 preventDefault — 讓 Slate 反白與點擊正常運作
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      captured: false,
    }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    if (!drag.captured) {
      const dx = Math.abs(e.clientX - drag.startX)
      const dy = Math.abs(e.clientY - drag.startY)
      if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) return
      // 過 threshold:搶 capture、清原生反白、進入 dnd 模式
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // 某些瀏覽器在元素已移出時會丟,忽略
      }
      const sel = window.getSelection()
      if (sel) sel.removeAllRanges()
      drag.captured = true
      if (path) useBlockDnd.getState().start(path)
    }
    // 更新 drop target
    const t = dropTargetAtPoint(e.clientX, e.clientY)
    // 不允許 drop 到自己同一個位置(視覺乾淨)
    if (
      t &&
      path &&
      Path.equals(t.path, path)
    ) {
      useBlockDnd.getState().setDropTarget(null)
    } else {
      useBlockDnd.getState().setDropTarget(t)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) {
      return
    }
    const wasDragging = drag.captured
    dragRef.current = null
    if (!wasDragging) {
      // 沒過 threshold → Slate 接管,什麼都不做
      return
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    const target = useBlockDnd.getState().dropTarget
    const source = useBlockDnd.getState().draggingPath
    useBlockDnd.getState().end()
    if (!source || !target) return
    if (Path.equals(source, target.path)) return
    // 計算最終插入索引(target before/after → 索引)
    let toIndex = target.path[0]
    if (target.position === 'after') toIndex += 1
    // 如果搬離原位置在前,索引要 -1(移除後後面的 index 退一格)
    if (source[0] < toIndex) toIndex -= 1
    if (source[0] === toIndex) return
    Transforms.moveNodes(editor, {
      at: source,
      to: [toIndex],
    })
  }

  const onPointerCancel = () => {
    if (dragRef.current?.captured) {
      useBlockDnd.getState().end()
    }
    dragRef.current = null
  }

  // inline element(card-ref)不能用 div wrap,會破壞 <p><div> HTML 規則
  // 也沒必要拖曳(只有頂層 block reorder)
  if (!draggable) {
    return <>{children}</>
  }
  return (
    <div
      ref={wrapRef}
      data-block-path={path ? JSON.stringify(path) : undefined}
      className={[
        'cardbox-block-wrap',
        isDragging ? 'is-dragging' : '',
        dropHere === 'before' ? 'drop-before' : '',
        dropHere === 'after' ? 'drop-after' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {children}
    </div>
  )
}

// Leaf 渲染:把 mark 加上樣式(順序對應 serializer 內到外)
function renderLeaf({ attributes, children, leaf }: RenderLeafProps) {
  let rendered = children
  if (leaf.code) rendered = <code>{rendered}</code>
  if (leaf.italic) rendered = <em>{rendered}</em>
  if (leaf.highlight)
    rendered = (
      <mark style={{ background: '#fff59d', padding: '0 2px', borderRadius: 2 }}>
        {rendered}
      </mark>
    )
  if (leaf.bold) rendered = <strong>{rendered}</strong>
  return <span {...attributes}>{rendered}</span>
}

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
  const slashCallbacksRef = useRef({
    onSlashTyped: (_p: Point, _domRect: DOMRect | null) => {},
    onWikilinkOpen: (_anchorBeforeBrackets: Point, _domRect: DOMRect | null) => {},
  })

  const editor = useMemo(() => {
    const e = withMarkdownShortcuts(withHistory(withReact(createEditor())))
    // table = void block;card-ref = inline void(紫色 chip)
    const { isVoid, isInline } = e
    e.isVoid = (n) => (n.type === 'table' || n.type === 'card-ref' ? true : isVoid(n))
    e.isInline = (n) => (n.type === 'card-ref' ? true : isInline(n))
    const { insertText } = e
    e.insertText = (text) => {
      insertText(text)
      const sel = e.selection
      if (!sel) return
      // 共用工具:取 cursor 的 DOM rect 以便定位 portal menu
      const getDomRect = (): DOMRect | null => {
        try {
          const domSel = window.getSelection()
          if (domSel && domSel.rangeCount > 0) {
            return domSel.getRangeAt(0).getBoundingClientRect()
          }
        } catch {
          // ignore
        }
        return null
      }
      // / 觸發 slash menu(在任何 paragraph 都可)
      if (text === '/') {
        const slashPoint: Point = {
          path: sel.anchor.path,
          offset: sel.anchor.offset - 1,
        }
        slashCallbacksRef.current.onSlashTyped(slashPoint, getDomRect())
        return
      }
      // [[ 觸發卡片搜尋(只在第二個 [ 進來且前一個字也是 [)
      if (text === '[' && sel.anchor.offset >= 2) {
        const node = Editor.node(e, sel.anchor.path)[0]
        if (Text.isText(node) && node.text.slice(sel.anchor.offset - 2, sel.anchor.offset) === '[[') {
          // anchor 指向第一個 [ 之前的位置
          const anchorBeforeBrackets: Point = {
            path: sel.anchor.path,
            offset: sel.anchor.offset - 2,
          }
          slashCallbacksRef.current.onWikilinkOpen(anchorBeforeBrackets, getDomRect())
        }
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

  // 套用 wikilink 選的卡片:刪除 [[query 文字 → 插入 card-ref void
  const applyCardRefHit = useCallback(
    (hit: CardRefHit) => {
      const anchor = refAnchorRef.current
      const sel = editor.selection
      if (!anchor || !sel) {
        closeRefMenu()
        return
      }
      Transforms.select(editor, { anchor, focus: sel.anchor })
      Transforms.delete(editor)
      Transforms.insertNodes(editor, {
        type: 'card-ref',
        targetId: hit.id,
        children: [{ text: '' }],
      })
      // 移到 card-ref 之後一格,避免游標停在 void 內
      Transforms.move(editor, { distance: 1, unit: 'offset' })
      closeRefMenu()
    },
    [editor, closeRefMenu],
  )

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
      const blockMatch = (n: unknown) =>
        SlateElement.isElement(n) && Editor.isBlock(editor, n)
      if (item.type === 'todo-item') {
        Transforms.setNodes(editor, { type: 'todo-item', checked: false }, { match: blockMatch })
      } else if (item.type === 'table') {
        // table 是 void block,要插入新節點而不是 setNodes
        // 預設 3×3 GFM 模板
        const template = [
          '|  |  |  |',
          '|---|---|---|',
          '|  |  |  |',
          '|  |  |  |',
        ].join('\n')
        Transforms.insertNodes(editor, {
          type: 'table',
          raw: template,
          children: [{ text: '' }],
        })
      } else {
        Transforms.setNodes(editor, { type: item.type }, { match: blockMatch })
        // 從 todo-item 切到別種時,清掉殘留的 checked 欄位避免型別污染
        Transforms.unsetNodes(editor, 'checked', { match: blockMatch })
      }
      closeMenu()
    },
    [editor, closeMenu],
  )

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onChange = useCallback(
    (newValue: Descendant[]) => {
      setValue(newValue)
      const sel = editor.selection
      // SlashMenu filter 重算
      if (menuOpen) {
        const slash = slashAnchorRef.current
        if (!slash || !sel || !Range.isCollapsed(sel)) {
          closeMenu()
        } else if (
          !Path.equals(slash.path, sel.anchor.path) ||
          sel.anchor.offset <= slash.offset
        ) {
          closeMenu()
        } else {
          const node = Editor.node(editor, slash.path)[0]
          if (!Text.isText(node)) {
            closeMenu()
          } else {
            const filterText = node.text.slice(slash.offset + 1, sel.anchor.offset)
            if (filterText.includes(' ') || filterText.includes('\n')) {
              closeMenu()
            } else {
              setMenuFilter(filterText)
              setMenuActive(0)
            }
          }
        }
      }
      // CardRefMenu query 重算(anchor 是 [[ 之前,query 從 anchor + 2 開始)
      if (refMenuOpen) {
        const anchor = refAnchorRef.current
        if (!anchor || !sel || !Range.isCollapsed(sel)) {
          closeRefMenu()
        } else if (
          !Path.equals(anchor.path, sel.anchor.path) ||
          sel.anchor.offset <= anchor.offset + 2
        ) {
          closeRefMenu()
        } else {
          const node = Editor.node(editor, anchor.path)[0]
          if (!Text.isText(node)) {
            closeRefMenu()
          } else {
            const queryText = node.text.slice(anchor.offset + 2, sel.anchor.offset)
            // 換行或結束 ]] 都關
            if (queryText.includes('\n') || queryText.includes(']')) {
              closeRefMenu()
            } else {
              setRefMenuQuery(queryText)
              setRefMenuActive(0)
            }
          }
        }
      }
    },
    [menuOpen, refMenuOpen, editor, closeMenu, closeRefMenu],
  )

  const valueRef = useRef(value)
  valueRef.current = value

  // 防抖儲存(IME 組字中跳過,等 compositionend 後再存)
  // wikilink diff 跟 md 一起寫:filter 出指向自己的(應極少數,但避免)+ 不存在的卡
  const writeAndSyncWikilinks = useCallback((md: string) => {
    const current = useCardStore.getState().cards.get(card.id)
    if (current && current.md !== md) {
      useCardStore.getState().updateMd(card.id, md)
    }
    const cards = useCardStore.getState().cards
    const targets = extractWikilinkTargets(md).filter(
      (t) => t !== card.id && cards.has(t),
    )
    replaceWikilinks(card.id, targets)
  }, [card.id])

  useEffect(() => {
    const handle = setTimeout(() => {
      if (ime.isComposing()) return
      writeAndSyncWikilinks(slateToMd(value))
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [value, ime, writeAndSyncWikilinks])

  // 退出編輯 unmount 時最後 flush
  useEffect(() => {
    return () => {
      if (ime.isComposing()) return
      writeAndSyncWikilinks(slateToMd(valueRef.current))
    }
  }, [ime, writeAndSyncWikilinks])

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
