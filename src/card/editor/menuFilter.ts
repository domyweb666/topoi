import { Editor, Path, Range, Text } from 'slate'
import type { Point } from 'slate'

// onChange 時根據當前 selection 與 menu anchor 計算 SlashMenu / CardRefMenu 的新狀態
// 回傳:
// - { close: true } → 關掉 menu
// - { filter: '...' } → 更新 filter 字串
// - null → 不變(理論上不會發生,所有 path 都會走到上面兩個)

type Result = { close: true } | { filter: string }

// SlashMenu:anchor 指向 `/` 字元的位置,filter = 從 anchor+1 到 cursor 的文字
export function computeSlashFilter(
  editor: Editor,
  slash: Point,
): Result {
  const sel = editor.selection
  if (!sel || !Range.isCollapsed(sel)) return { close: true }
  if (
    !Path.equals(slash.path, sel.anchor.path) ||
    sel.anchor.offset <= slash.offset
  ) {
    return { close: true }
  }
  const node = Editor.node(editor, slash.path)[0]
  if (!Text.isText(node)) return { close: true }
  const filterText = node.text.slice(slash.offset + 1, sel.anchor.offset)
  if (filterText.includes(' ') || filterText.includes('\n')) {
    return { close: true }
  }
  return { filter: filterText }
}

// CardRefMenu:anchor 指向 `[[` 之前,query = 從 anchor+2 到 cursor 的文字
export function computeRefFilter(
  editor: Editor,
  anchor: Point,
): Result {
  const sel = editor.selection
  if (!sel || !Range.isCollapsed(sel)) return { close: true }
  if (
    !Path.equals(anchor.path, sel.anchor.path) ||
    sel.anchor.offset <= anchor.offset + 2
  ) {
    return { close: true }
  }
  const node = Editor.node(editor, anchor.path)[0]
  if (!Text.isText(node)) return { close: true }
  const queryText = node.text.slice(anchor.offset + 2, sel.anchor.offset)
  // 換行或結束 ]] 都關
  if (queryText.includes('\n') || queryText.includes(']')) {
    return { close: true }
  }
  return { filter: queryText }
}
