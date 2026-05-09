import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Editor, Range, Transforms } from 'slate'
import { ReactEditor, useSlate } from 'slate-react'
import type { CardboxBlockType } from '../markdown'

// Slate 浮動格式工具列(對齊 Heptabase bubble menu 規格)
// 觸發:selection 不為 null 且 !Range.isCollapsed → 浮在選區上方
// 取消:selection 為 null / collapsed / 點 ESC

type Mark = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight'

const ALL_MARKS: Mark[] = ['bold', 'italic', 'underline', 'strikethrough', 'code', 'highlight']

type BlockOption = {
  type: CardboxBlockType
  label: string
}

const BLOCK_OPTIONS: BlockOption[] = [
  { type: 'paragraph', label: 'Paragraph' },
  { type: 'heading-1', label: 'Heading 1' },
  { type: 'heading-2', label: 'Heading 2' },
  { type: 'heading-3', label: 'Heading 3' },
  { type: 'list-item', label: 'Bullet list' },
  { type: 'numbered-list-item', label: 'Numbered list' },
  { type: 'todo-item', label: 'Todo list' },
  { type: 'block-quote', label: 'Quote' },
]

function isMarkActive(editor: Editor, mark: Mark): boolean {
  const marks = Editor.marks(editor)
  return marks ? Boolean(marks[mark]) : false
}

function toggleMark(editor: Editor, mark: Mark): void {
  if (isMarkActive(editor, mark)) Editor.removeMark(editor, mark)
  else Editor.addMark(editor, mark, true)
}

// 取目前選區所在的最近 block 類型(用第一個 block 為準)
function currentBlockType(editor: Editor): CardboxBlockType | null {
  const { selection } = editor
  if (!selection) return null
  const [match] = Editor.nodes(editor, {
    match: (n) => Editor.isBlock(editor, n as Parameters<typeof Editor.isBlock>[1]),
    mode: 'lowest',
  })
  if (!match) return null
  const node = match[0] as { type?: CardboxBlockType }
  return node.type ?? null
}

function setBlockType(editor: Editor, type: CardboxBlockType): void {
  // 簡化版:只改 type,todo-item 補 checked、indent 一律重設為 0
  const baseProps: Record<string, unknown> = { type }
  if (type === 'todo-item') baseProps.checked = false
  Transforms.setNodes(editor, baseProps as Parameters<typeof Transforms.setNodes>[1], {
    match: (n) => Editor.isBlock(editor, n as Parameters<typeof Editor.isBlock>[1]),
    mode: 'lowest',
  })
}

export function BubbleMenu() {
  const editor = useSlate()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [blockMenuOpen, setBlockMenuOpen] = useState(false)

  // 計算位置(用 selection 的 client rect)
  useLayoutEffect(() => {
    const sel = editor.selection
    if (!sel || Range.isCollapsed(sel) || !ReactEditor.isFocused(editor)) {
      setPos(null)
      setBlockMenuOpen(false)
      return
    }
    let domRange: Range | null = null
    try {
      domRange = ReactEditor.toDOMRange(editor, sel) as unknown as Range
    } catch {
      setPos(null)
      return
    }
    const rect = (domRange as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      setPos(null)
      return
    }
    // 暫設,實際定位等 menu 量好寬度後在下方 effect 校正
    setPos({ top: rect.top - 48, left: rect.left + rect.width / 2 })
  })

  // selection 變更後,根據 menu 寬度校正水平居中(避免最初 setPos 時 menu 還沒 mount)
  useEffect(() => {
    if (!pos || !ref.current) return
    const menuRect = ref.current.getBoundingClientRect()
    const desiredLeft = pos.left - menuRect.width / 2
    // 視口邊界
    const minLeft = 8
    const maxLeft = window.innerWidth - menuRect.width - 8
    const clamped = Math.max(minLeft, Math.min(maxLeft, desiredLeft))
    if (Math.abs(clamped - (pos.left - menuRect.width / 2)) > 0.5) {
      // 不更新 state(避免無限 re-render),直接改 style
      ref.current.style.left = `${clamped}px`
    } else {
      ref.current.style.left = `${desiredLeft}px`
    }
    ref.current.style.top = `${Math.max(8, pos.top)}px`
  })

  if (!pos) return null

  // 阻止按鈕點擊讓 contenteditable 失焦,失焦會清掉 selection
  const stopMouseDown = (e: ReactMouseEvent) => {
    e.preventDefault()
  }

  const onMark = (m: Mark) => (e: ReactMouseEvent) => {
    e.preventDefault()
    toggleMark(editor, m)
  }

  const blockType = currentBlockType(editor)
  const blockLabel =
    BLOCK_OPTIONS.find((b) => b.type === blockType)?.label ?? 'Paragraph'

  const onPickBlock = (type: CardboxBlockType) => (e: ReactMouseEvent) => {
    e.preventDefault()
    setBlockType(editor, type)
    setBlockMenuOpen(false)
  }

  return createPortal(
    <div
      ref={ref}
      className="cardbox-bubble-menu"
      onMouseDown={stopMouseDown}
      style={menuStyle}
    >
      <button
        type="button"
        className="cardbox-bubble-block"
        onClick={(e) => {
          e.preventDefault()
          setBlockMenuOpen((v) => !v)
        }}
      >
        {blockLabel}
        <span className="cardbox-bubble-chev">▾</span>
      </button>
      {blockMenuOpen && (
        <div className="cardbox-bubble-block-menu">
          {BLOCK_OPTIONS.map((b) => (
            <button
              key={b.type}
              type="button"
              className={blockType === b.type ? 'is-active' : ''}
              onClick={onPickBlock(b.type)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
      <div className="cardbox-bubble-sep" />
      {ALL_MARKS.map((m) => (
        <button
          key={m}
          type="button"
          className={`cardbox-bubble-btn${isMarkActive(editor, m) ? ' is-active' : ''}`}
          onClick={onMark(m)}
          title={MARK_TITLE[m]}
        >
          {MARK_LABEL[m]}
        </button>
      ))}
    </div>,
    document.body
  )
}

const menuStyle: CSSProperties = {
  position: 'fixed',
  zIndex: 6000,
}

const MARK_LABEL: Record<Mark, string> = {
  bold: 'B',
  italic: 'I',
  underline: 'U',
  strikethrough: 'S',
  code: '</>',
  highlight: 'H',
}

const MARK_TITLE: Record<Mark, string> = {
  bold: '粗體 (Ctrl+B)',
  italic: '斜體 (Ctrl+I)',
  underline: '底線(僅編輯期,序列化會丟失)',
  strikethrough: '刪除線 ~~xxx~~',
  code: '行內程式碼',
  highlight: '螢光底色 ==xxx==',
}
