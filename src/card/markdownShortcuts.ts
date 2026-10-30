import {
  Editor,
  Element as SlateElement,
  Point,
  Range,
  Text,
  Transforms,
} from 'slate'
import type { CardboxBlockType, CustomText } from './markdown'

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
  // 選取 markers + 內文 → 刪掉 → 直接 insertNodes 一個帶 mark 的 text node
  // 為什麼不用 Transforms.insertText + addMark:Slate 0.124 的 insertText 會繼承
  // 當前 selection leaf 的 marks(此時為空 paragraph 的空 text leaf,沒 mark),
  // 不會用 editor.marks pending 狀態。直接 insertNodes 才能可靠帶 mark
  Transforms.select(editor, range)
  Transforms.delete(editor)
  const markObj: Partial<CustomText> = { [found.mark]: true }
  Transforms.insertNodes(editor, { text: found.innerText, ...markObj })
  // insertNodes 後游標會落在新 text 後,再 insert 一個空 text(沒 mark)讓繼續輸入
  // 不會繼承 highlight。否則繼續打字會一直黃底
  Transforms.insertNodes(editor, { text: '' })
  return true
}

// URL 自動套 link:游標前是 `https://example.com<space>` 的形態時,把 URL 部份
// 包成 link inline。只在純文字 leaf 上觸發(URL 不在 bold/highlight 等 mark 內),
// 也避開 code-block。
const URL_BEFORE_SPACE_RE = /(^|[\s])(https?:\/\/[^\s<>[\]()]+)$/
function tryAutoLinkUrl(editor: Editor): boolean {
  const { selection } = editor
  if (!selection || !Range.isCollapsed(selection)) return false

  const [match] = Editor.nodes(editor, {
    match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n),
  })
  if (!match) return false
  const [block] = match
  if (!SlateElement.isElement(block)) return false
  if (block.type === 'code-block') return false

  // 取游標所在 leaf 的 text;若 leaf 帶 mark(bold/italic/...)就不自動連結,
  // 避免破壞既有 mark 結構
  const leafEntry = Editor.leaf(editor, selection.anchor)
  const [leaf, leafPath] = leafEntry
  if (!Text.isText(leaf)) return false
  if (leaf.bold || leaf.italic || leaf.code || leaf.highlight || leaf.strikethrough) return false

  // 游標前的字串(到空白為止已含;Slate 已插入空白,cursor 就在空白後)
  const cursorOffset = selection.anchor.offset
  const textBeforeCursor = leaf.text.slice(0, cursorOffset)
  // textBeforeCursor 結尾應是空白(剛打進去那個);拿掉去看真正的 URL
  if (!textBeforeCursor.endsWith(' ')) return false
  const beforeSpace = textBeforeCursor.slice(0, -1)
  const m = URL_BEFORE_SPACE_RE.exec(beforeSpace)
  if (!m) return false

  const url = m[2]
  // URL 起點 = cursor - 1 (剛打的空白) - url.length
  const urlStart = cursorOffset - 1 - url.length
  const urlEnd = cursorOffset - 1 // 不含那個空白

  // 選取 URL 範圍 → 刪掉 → 插 link inline + 它後面的空白(維持輸入流暢)
  const range = {
    anchor: { path: leafPath, offset: urlStart },
    focus: { path: leafPath, offset: urlEnd },
  }
  Transforms.select(editor, range)
  Transforms.delete(editor)
  Transforms.insertNodes(editor, {
    type: 'link',
    url,
    children: [{ text: url }],
  })
  // 把游標移到 link 後面(Slate 會自動補空 text node,移到那)
  // 加回剛剛被吞掉的空白(其實沒被吞,因為剛剛 delete 的是 URL 範圍,不含 cursor 上的空白)
  // 但 insertNodes 完游標跑到 link 內部,要 move 到外面
  Transforms.move(editor, { unit: 'offset', distance: 1 })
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
        // todo:從 paragraph 一次打 `- [ ] ` 走這邊,但實際使用者體驗 `-`+空白會
        // 先被 BLOCK_SHORTCUTS 攔截變成 list-item。所以再處理「list-item 內行首
        // `[ ]` 或 `[x]` + 空白」的升級路徑(下方 inListItem 區塊處理)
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
        // 問題集的一條問題:`- [?] ` 或(被 list-item shortcut 搶走後)`[?] `
        const inListItemQ = SlateElement.isElement(block) && block.type === 'list-item'
        if ((inParagraph && beforeText === '- [?]') || (inListItemQ && beforeText === '[?]')) {
          Transforms.select(editor, range)
          Transforms.delete(editor)
          Transforms.setNodes(
            editor,
            { type: 'question-item', indent: 0 },
            { match: (n) => SlateElement.isElement(n) && Editor.isBlock(editor, n) },
          )
          return
        }
        // 升級路徑:已在 list-item,行首打 `[ ]` 或 `[x]` + 空白 → todo
        // 這條 catch 使用者打 `- [ ] ` 中段被 list-item shortcut 搶走後的情境
        const inListItem = SlateElement.isElement(block) && block.type === 'list-item'
        const upgradeMatch = /^\[( |x|X)\]$/.exec(beforeText)
        if (inListItem && upgradeMatch) {
          Transforms.select(editor, range)
          Transforms.delete(editor)
          Transforms.setNodes(
            editor,
            {
              type: 'todo-item',
              indent: 0,
              checked: upgradeMatch[1].toLowerCase() === 'x',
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
    // URL 自動套 link:剛剛打的是空白,且前面是 https?://... → 把 URL 包成 link inline
    if (text === ' ') {
      tryAutoLinkUrl(editor)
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
              block.type === 'todo-item' ||
              block.type === 'question-item') &&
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
            block.type === 'todo-item' ||
            block.type === 'question-item') &&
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
