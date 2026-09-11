import { Editor, Element as SlateElement, Transforms } from 'slate'
import { ReactEditor } from 'slate-react'
import type {
  ListItemElement,
  NumberedListItemElement,
  TodoItemElement,
} from '../markdown'

const MAX_INDENT = 4

// 處理 Backspace:在 toggle 內(summary 開頭 / 空 body 第一個 block 開頭)時,
// 把整個 toggle 換成空 paragraph,避免 Slate 預設 merge 把 summary 弄壞。
// 處理完返回 true,呼叫端就 e.preventDefault() + return。
export function handleToggleBackspace(editor: Editor): boolean {
  const sel = editor.selection
  if (!sel) return false
  let togglePath: number[] | null = null
  for (const [node, path] of Editor.levels(editor, { at: sel.anchor.path })) {
    if (SlateElement.isElement(node) && node.type === 'toggle') {
      togglePath = path as number[]
      break
    }
  }
  if (!togglePath) return false
  const cursorAtStart = sel.anchor.offset === 0 && sel.focus.offset === 0
  const start = Editor.start(editor, togglePath)
  const cursorIsAtToggleStart =
    cursorAtStart &&
    sel.anchor.path.length === start.path.length &&
    sel.anchor.path.every((v, i) => v === start.path[i])
  const toggleNode = Editor.node(editor, togglePath)[0]
  const isToggleEmpty =
    SlateElement.isElement(toggleNode) &&
    toggleNode.type === 'toggle' &&
    toggleNode.children.length <= 2 &&
    toggleNode.children.every(
      (c) => SlateElement.isElement(c) && Editor.isEmpty(editor, c),
    )
  if (!cursorIsAtToggleStart && !isToggleEmpty) return false

  Transforms.removeNodes(editor, { at: togglePath })
  Transforms.insertNodes(
    editor,
    { type: 'paragraph', children: [{ text: '' }] },
    { at: togglePath },
  )
  try {
    Transforms.select(editor, Editor.start(editor, togglePath))
  } catch {
    // ignore
  }
  return true
}

// 在 toggle-summary 內按 Enter:不要 split summary,改成跳到 toggle body 第一個 block。
export function handleToggleSummaryEnter(editor: Editor): boolean {
  const [summaryMatch] = Editor.nodes(editor, {
    match: (n) => SlateElement.isElement(n) && n.type === 'toggle-summary',
  })
  if (!summaryMatch) return false
  const [, summaryPath] = summaryMatch
  const togglePath = summaryPath.slice(0, -1)
  const firstBodyPath = [...togglePath, 1]
  try {
    Transforms.select(editor, Editor.start(editor, firstBodyPath))
  } catch {
    // body 可能還沒展出來;插一個空 paragraph 再 select
    Transforms.insertNodes(
      editor,
      { type: 'paragraph', children: [{ text: '' }] },
      { at: firstBodyPath },
    )
    Transforms.select(editor, Editor.start(editor, firstBodyPath))
  }
  return true
}

// Tab / Shift+Tab 在 list / numbered / todo 內調整 indent
export function handleListTab(editor: Editor, shiftKey: boolean): boolean {
  const [match] = Editor.nodes(editor, {
    match: (n) =>
      SlateElement.isElement(n) &&
      (n.type === 'list-item' ||
        n.type === 'numbered-list-item' ||
        n.type === 'todo-item'),
  })
  if (!match) return false
  const block = match[0] as
    | ListItemElement
    | NumberedListItemElement
    | TodoItemElement
  const current = block.indent ?? 0
  const next = shiftKey
    ? Math.max(0, current - 1)
    : Math.min(MAX_INDENT, current + 1)
  if (next !== current) {
    Transforms.setNodes(editor, { indent: next }, { match: (n) => n === block })
  }
  return true
}

// Ctrl+; 叫出符號選單(多米 2026-09-12)。做法是替使用者打 `/符`:
// `/` 走既有的 slash 觸發開選單,`符` 進 filter 讓選單只列符號,選完 `/符` 一起刪掉。
// 不另開一套選單狀態 —— CardEditor 已經貼著 400 行上限
export function handleSymbolHotkey(editor: Editor, e: React.KeyboardEvent): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key !== ';') return false
  e.preventDefault()
  // Slate 的 selectionchange 是 throttle 100ms 才同步進模型;剛按完 End / 點完位置就按
  // 快捷鍵,editor.selection 可能還是舊的。先從 DOM 把游標位置拿回來再插字
  try {
    const domSel = window.getSelection()
    const range = domSel
      ? ReactEditor.toSlateRange(editor, domSel, { exactMatch: false, suppressThrow: true })
      : null
    if (range) Transforms.select(editor, range)
  } catch {
    // DOM selection 不在編輯器裡就用模型現有的
  }
  editor.insertText('/')
  // `符` 要等 React 把「選單已開」commit 之後再進來,onChange 才會把它算進 filter;
  // 同一個事件裡連打兩個字,第二個字進來時 menuOpen 還是舊值 false,filter 不會更新
  window.setTimeout(() => editor.insertText('符'), 0)
  return true
}
