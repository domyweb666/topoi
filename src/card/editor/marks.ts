import { Editor } from 'slate'

// 行內 mark 的開關邏輯。BubbleMenu 的按鈕與 CardEditor 的 Ctrl/⌘+B、I 快捷鍵
// 共用同一套(2026-07-17)。
//
// 為什麼從 BubbleMenu.tsx 拆出來:元件檔只能 export 元件,不然 react-refresh
// 整頁 reload(同 slashItems.ts 的理由,eslint react-refresh/only-export-components)。

export type Mark = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight'

export function isMarkActive(editor: Editor, mark: Mark): boolean {
  const marks = Editor.marks(editor)
  return marks ? Boolean(marks[mark]) : false
}

export function toggleMark(editor: Editor, mark: Mark): void {
  if (isMarkActive(editor, mark)) Editor.removeMark(editor, mark)
  else Editor.addMark(editor, mark, true)
}
