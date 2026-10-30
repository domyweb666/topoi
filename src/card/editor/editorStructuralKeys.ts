import { Editor, Element as SlateElement, Transforms } from 'slate'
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
        n.type === 'todo-item' ||
        n.type === 'question-item'),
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

