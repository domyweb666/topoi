import {
  Editor,
  Element as SlateElement,
  Point,
  Range,
  Text,
  Transforms,
} from 'slate'
import type { CardboxBlockType } from './markdown'

// 區塊 shortcut:行首 prefix + 空白 → 換成對應區塊類型
const BLOCK_SHORTCUTS: Record<string, CardboxBlockType> = {
  '#': 'heading-1',
  '##': 'heading-2',
  '###': 'heading-3',
  '-': 'list-item',
  '*': 'list-item',
  '+': 'list-item',
  '>': 'block-quote',
}

// 行內 marker → mark 類型
type InlineMark = 'bold' | 'italic' | 'code' | 'highlight'

function findInlineMarkAtCursor(
  text: string,
): { mark: InlineMark; innerText: string; start: number; end: number } | null {
  // **bold**(優先 — 比 *italic* 長)
  let m = /\*\*([^*\n]+?)\*\*$/.exec(text)
  if (m) return { mark: 'bold', innerText: m[1], start: text.length - m[0].length, end: text.length }

  // ==highlight==(在 italic / code 之前)
  m = /==([^=\n]+?)==$/.exec(text)
  if (m) return { mark: 'highlight', innerText: m[1], start: text.length - m[0].length, end: text.length }

  // `code`
  m = /`([^`\n]+?)`$/.exec(text)
  if (m) return { mark: 'code', innerText: m[1], start: text.length - m[0].length, end: text.length }

  // *italic* — 前面必須不是 *(避免吃掉 **xx*)
  m = /(?:^|[^*])\*([^*\n]+?)\*$/.exec(text)
  if (m) {
    const consumed = m[1].length + 2 // `*` + inner + `*`
    return { mark: 'italic', innerText: m[1], start: text.length - consumed, end: text.length }
  }
  return null
}

// 在剛 insertText 完的位置嘗試套行內 mark。回傳 true = 有套
function tryApplyInlineMark(editor: Editor): boolean {
  const { selection } = editor
  if (!selection || !Range.isCollapsed(selection)) return false

  const [match] = Editor.nodes(editor, {
    match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
  })
  if (!match) return false
  const [block, blockPath] = match
  if (!SlateElement.isElement(block)) return false
  // code-block 內不處理(裡面的 ` 是程式碼,不是 marker)
  if (block.type === 'code-block') return false
  // 只處理 single text node + 沒既有 mark 的 block(簡化邊界)
  if (block.children.length !== 1) return false
  const child = block.children[0]
  if (!Text.isText(child)) return false
  if (child.bold || child.italic || child.code) return false

  const text = child.text
  const cursorOffset = selection.anchor.offset
  if (cursorOffset !== text.length) return false // 只在 block 結尾觸發

  const found = findInlineMarkAtCursor(text)
  if (!found) return false

  const range = {
    anchor: { path: [...blockPath, 0], offset: found.start },
    focus: { path: [...blockPath, 0], offset: found.end },
  }
  // 選取 markers + 內文 → 刪掉 → 插入有 mark 的純文字
  Transforms.select(editor, range)
  Transforms.delete(editor)
  Editor.addMark(editor, found.mark, true)
  Transforms.insertText(editor, found.innerText)
  Editor.removeMark(editor, found.mark)
  return true
}

// Slate plugin
export function withMarkdownShortcuts<E extends Editor>(editor: E): E {
  const { insertText, deleteBackward, insertBreak } = editor

  editor.insertText = (text) => {
    const { selection } = editor

    // 區塊 shortcut(空白觸發)
    if (text === ' ' && selection && Range.isCollapsed(selection)) {
      const [match] = Editor.nodes(editor, {
        match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
      })
      if (match) {
        const [block, path] = match
        // numbered/todo 只能在 paragraph 起始處觸發,避免 list-item 內打 1. 也轉
        const inParagraph = SlateElement.isElement(block) && block.type === 'paragraph'
        const start = Editor.start(editor, path)
        const range = { anchor: selection.anchor, focus: start }
        const beforeText = Editor.string(editor, range)
        const newType = BLOCK_SHORTCUTS[beforeText]
        if (newType) {
          Transforms.select(editor, range)
          Transforms.delete(editor)
          Transforms.setNodes(
            editor,
            { type: newType },
            { match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n) },
          )
          return
        }
        // numbered list:`<n>.` 開頭 → 轉 numbered-list-item(序號讀回時重算,值不重要)
        if (inParagraph && /^\d+\.$/.test(beforeText)) {
          Transforms.select(editor, range)
          Transforms.delete(editor)
          Transforms.setNodes(
            editor,
            { type: 'numbered-list-item', indent: 0 },
            { match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n) },
          )
          return
        }
        // todo:`- [ ]` / `- [x]` 開頭 → todo-item
        const todoMatch = /^- \[( |x|X)\]$/.exec(beforeText)
        if (inParagraph && todoMatch) {
          Transforms.select(editor, range)
          Transforms.delete(editor)
          Transforms.setNodes(
            editor,
            {
              type: 'todo-item',
              indent: 0,
              checked: todoMatch[1].toLowerCase() === 'x',
            },
            { match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n) },
          )
          return
        }
      }
    }

    insertText(text)

    // 行內 mark shortcut(typing * / ` / = 後檢查)
    // 第二個 = 打進去時尾巴變成 ==xxx==,findInlineMarkAtCursor 直接 match,
    // 不需要再等空格(跟既有 ** 觸發機制一致)
    if (text === '*' || text === '`' || text === '=') {
      tryApplyInlineMark(editor)
    }
  }

  editor.deleteBackward = (unit) => {
    const { selection } = editor
    if (selection && Range.isCollapsed(selection)) {
      const [match] = Editor.nodes(editor, {
        match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
      })
      if (match) {
        const [block, path] = match
        const start = Editor.start(editor, path)
        if (
          SlateElement.isElement(block) &&
          block.type !== 'paragraph' &&
          Point.equals(selection.anchor, start)
        ) {
          // list / numbered / todo 縮排優先:有 indent 先退一階
          if (
            (block.type === 'list-item' ||
              block.type === 'numbered-list-item' ||
              block.type === 'todo-item') &&
            (block.indent ?? 0) > 0
          ) {
            Transforms.setNodes(editor, { indent: (block.indent ?? 0) - 1 })
            return
          }
          Transforms.setNodes(editor, { type: 'paragraph' })
          return
        }
      }
    }
    deleteBackward(unit)
  }

  editor.insertBreak = () => {
    const { selection } = editor
    if (selection && Range.isCollapsed(selection)) {
      const [match] = Editor.nodes(editor, {
        match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
      })
      if (match) {
        const [block] = match
        if (
          SlateElement.isElement(block) &&
          (block.type === 'heading-1' ||
            block.type === 'heading-2' ||
            block.type === 'heading-3')
        ) {
          insertBreak()
          Transforms.setNodes(editor, { type: 'paragraph' })
          return
        }
        // list / numbered / todo 在空 item 上按 Enter:
        // 有 indent 先退一階,沒 indent 則跳出回 paragraph
        if (
          SlateElement.isElement(block) &&
          (block.type === 'list-item' ||
            block.type === 'numbered-list-item' ||
            block.type === 'todo-item') &&
          block.children.every((c) => 'text' in c && c.text === '')
        ) {
          if ((block.indent ?? 0) > 0) {
            Transforms.setNodes(editor, { indent: (block.indent ?? 0) - 1 })
            return
          }
          Transforms.setNodes(editor, { type: 'paragraph' })
          return
        }
        // block-quote 在空 quote 上 Enter → 跳出
        if (
          SlateElement.isElement(block) &&
          block.type === 'block-quote' &&
          block.children.every((c) => 'text' in c && c.text === '')
        ) {
          Transforms.setNodes(editor, { type: 'paragraph' })
          return
        }
      }
    }
    insertBreak()
  }

  return editor
}
