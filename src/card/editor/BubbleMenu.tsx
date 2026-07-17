import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Editor, Element as SlateElement, Range, Transforms } from 'slate'
import { ReactEditor, useSlate } from 'slate-react'
import { isMac } from '../../app/platform'
import type { CardboxBlockType, HighlightColor } from '../markdown'
import { HIGHLIGHT_BG } from '../markdown'
import { IconGrip } from '../icons'
import { useSelectionDragOut } from './useSelectionDragOut'

// Slate 浮動格式工具列(對齊 Heptabase bubble menu 規格)
// 觸發:selection 不為 null 且 !Range.isCollapsed → 浮在選區上方
// 取消:selection 為 null / collapsed / 點 ESC

type Mark = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight'

// highlight 走自己的 popover(可選顏色),其他 5 個 mark 才用 onMark 直接 toggle
const TOGGLE_MARKS: Mark[] = ['bold', 'italic', 'underline', 'strikethrough', 'code']

const HIGHLIGHT_OPTIONS: HighlightColor[] = ['green', 'yellow', 'blue', 'pink', 'orange']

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

// export 給 CardEditor 的 Ctrl/⌘+B、I 快捷鍵共用同一套 toggle(2026-07-17)
export function toggleMark(editor: Editor, mark: Mark): void {
  if (isMarkActive(editor, mark)) Editor.removeMark(editor, mark)
  else Editor.addMark(editor, mark, true)
}

// 取目前選區所在的最近 block 類型(用第一個 block 為準)
function currentBlockType(editor: Editor): CardboxBlockType | null {
  const { selection } = editor
  if (!selection) return null
  const [match] = Editor.nodes(editor, {
    match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
    mode: 'lowest',
  })
  if (!match) return null
  const node = match[0] as { type?: CardboxBlockType }
  return node.type ?? null
}

function setBlockType(editor: Editor, type: CardboxBlockType): void {
  // codebase 其他地方(markdownShortcuts / SlashApply)都用 SlateElement.isElement + Editor.isBlock
  // 之前單用 Editor.isBlock 似乎沒匹配到目標 block(行為上 click 後 type 不變),改回統一寫法
  const baseProps: Record<string, unknown> = { type }
  if (type === 'todo-item') baseProps.checked = false
  Transforms.setNodes(editor, baseProps as Parameters<typeof Transforms.setNodes>[1], {
    match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
    mode: 'lowest',
  })
}

export function BubbleMenu() {
  const editor = useSlate()
  const { onGripPointerDown } = useSelectionDragOut(editor)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [blockMenuOpen, setBlockMenuOpen] = useState(false)
  const [highlightMenuOpen, setHighlightMenuOpen] = useState(false)
  // 記住「上次選的色」— 之後按 H 主鈕直接套用,不必再開選單
  const [lastUsedHighlight, setLastUsedHighlight] = useState<HighlightColor>('green')
  // 在 menu 互動前快照 selection — 防止點 portal 元素時某些瀏覽器 race condition
  // 把 contenteditable 的 selection 清掉 → setNodes 沒目標 → 看起來像「按鈕沒反應」
  const savedSelectionRef = useRef<Range | null>(null)

  // 計算位置(用 selection 的 client rect)
  // 注意:setPos 必須 dedupe — 否則每次 render 都拋出新 {top, left} 物件,
  // React 比較 Object.is 永遠不相等 → 觸發 re-render → effect 再跑 → 無限迴圈
  // (歷史教訓:Maximum update depth exceeded 就是這條)
  // 不能給 deps:editor.selection 是同一個 editor 物件上的 mutable 欄位,
  // 只能每次 render 重新量;setPos 都有 dedupe,不會無限迴圈(見上方歷史教訓)
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- DOM selection 量測後定位,官方 Slate bubble menu 模式 */
  useLayoutEffect(() => {
    const sel = editor.selection
    if (!sel || Range.isCollapsed(sel) || !ReactEditor.isFocused(editor)) {
      setPos((prev) => (prev === null ? prev : null))
      setBlockMenuOpen((prev) => (prev === false ? prev : false))
      return
    }
    let domRange: Range
    try {
      domRange = ReactEditor.toDOMRange(editor, sel) as unknown as Range
    } catch {
      setPos((prev) => (prev === null ? prev : null))
      return
    }
    const rect = (domRange as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      setPos((prev) => (prev === null ? prev : null))
      return
    }
    const top = rect.top - 48
    const left = rect.left + rect.width / 2
    setPos((prev) =>
      prev && prev.top === top && prev.left === left ? prev : { top, left },
    )
  })
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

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
  // 同時把當下的 editor.selection 快照起來,套用 mark / block 前還原(雙保險)
  const stopMouseDown = (e: ReactMouseEvent) => {
    e.preventDefault()
    if (editor.selection) savedSelectionRef.current = editor.selection
  }

  // 套用前確保 editor 有 focus + selection
  const restoreFocus = () => {
    if (!editor.selection && savedSelectionRef.current) {
      Transforms.select(editor, savedSelectionRef.current)
    }
    try {
      ReactEditor.focus(editor)
    } catch {
      // 編輯器尚未 mount 完整時偶爾會丟,忽略
    }
  }

  const onMark = (m: Mark) => (e: ReactMouseEvent) => {
    e.preventDefault()
    restoreFocus()
    toggleMark(editor, m)
  }

  // highlight 套色:先清掉舊 highlight + 顏色,再加新色
  // (避免 selection 跨多色時殘留)
  const applyHighlight = (color: HighlightColor) => {
    Editor.removeMark(editor, 'highlight')
    Editor.removeMark(editor, 'highlightColor')
    Editor.addMark(editor, 'highlight', true)
    Editor.addMark(editor, 'highlightColor', color)
  }

  const clearHighlight = () => {
    Editor.removeMark(editor, 'highlight')
    Editor.removeMark(editor, 'highlightColor')
  }

  // 取目前 selection 的 highlight color(用於顯示 active swatch)
  const currentHighlight = (() => {
    const marks = Editor.marks(editor)
    if (!marks?.highlight) return null
    return (marks.highlightColor as HighlightColor | undefined) ?? 'green'
  })()

  // 點 H 主按鈕:已 highlight → 清除;沒 highlight → 套用「上次用的顏色」
  // (對齊截圖示範:Last used 區塊;預設綠)
  const onToggleHighlight = (e: ReactMouseEvent) => {
    e.preventDefault()
    restoreFocus()
    if (currentHighlight) clearHighlight()
    else applyHighlight(lastUsedHighlight)
    setHighlightMenuOpen(false)
  }

  const onApplyHighlight = (color: HighlightColor) => (e: ReactMouseEvent) => {
    e.preventDefault()
    restoreFocus()
    applyHighlight(color)
    setLastUsedHighlight(color)
    setHighlightMenuOpen(false)
  }

  const onClearHighlight = (e: ReactMouseEvent) => {
    e.preventDefault()
    restoreFocus()
    clearHighlight()
    setHighlightMenuOpen(false)
  }

  const onToggleHighlightMenu = (e: ReactMouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setHighlightMenuOpen((v) => !v)
  }

  const blockType = currentBlockType(editor)
  const blockLabel =
    BLOCK_OPTIONS.find((b) => b.type === blockType)?.label ?? 'Paragraph'

  const onPickBlock = (type: CardboxBlockType) => (e: ReactMouseEvent) => {
    e.preventDefault()
    restoreFocus()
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
      {/* 6 點把手:按住往卡片外拖 = 把選取文字複製成新卡(對齊 Heptabase) */}
      <button
        type="button"
        className="cardbox-bubble-grip"
        onPointerDown={onGripPointerDown}
        title="拖到卡片外 = 建立新卡片"
        aria-label="拖曳選取內容成新卡片"
      >
        <IconGrip />
      </button>
      <div className="cardbox-bubble-sep" />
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
      {TOGGLE_MARKS.map((m) => (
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
      {/* Highlight:H 主按鈕直接 toggle(套用 last used 色 / 清除);
          ▾ chevron 才開色彩 popover。對齊 Heptabase / Notion 行為 */}
      <div className="cardbox-bubble-highlight" style={{ position: 'relative' }}>
        <button
          type="button"
          className={`cardbox-bubble-btn cardbox-bubble-h-main${currentHighlight ? ' is-active' : ''}`}
          onClick={onToggleHighlight}
          title={`螢光底色(目前色:${currentHighlight ?? lastUsedHighlight})`}
          style={
            currentHighlight
              ? { background: HIGHLIGHT_BG[currentHighlight], color: '#1f1f1f' }
              : undefined
          }
        >
          H
        </button>
        <button
          type="button"
          className="cardbox-bubble-btn cardbox-bubble-h-chev"
          onClick={onToggleHighlightMenu}
          title="選擇螢光顏色"
          aria-label="選擇螢光顏色"
        >
          ▾
        </button>
        {highlightMenuOpen && (
          <div className="cardbox-bubble-highlight-menu">
            {HIGHLIGHT_OPTIONS.map((color) => (
              <button
                key={color}
                type="button"
                className={`cardbox-bubble-swatch${currentHighlight === color ? ' is-active' : ''}`}
                style={{ background: HIGHLIGHT_BG[color] }}
                onClick={onApplyHighlight(color)}
                title={color}
                aria-label={`Highlight ${color}`}
              >
                A
              </button>
            ))}
            <button
              type="button"
              className="cardbox-bubble-swatch is-clear"
              onClick={onClearHighlight}
              title="清除"
              aria-label="Clear highlight"
            >
              ×
            </button>
          </div>
        )}
      </div>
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
  bold: `粗體 (${isMac ? '⌘' : 'Ctrl'}+B)`,
  italic: `斜體 (${isMac ? '⌘' : 'Ctrl'}+I)`,
  underline: '底線(僅編輯期,序列化會丟失)',
  strikethrough: '刪除線 ~~xxx~~',
  code: '行內程式碼',
  highlight: '螢光底色 ==xxx==',
}
