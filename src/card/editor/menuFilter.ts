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

// CardRefMenu:anchor 指向觸發符的第一個字元(`[[` 或 `@`)
// trigger 長度自動偵測:`@` = 1,`[[` = 2;query = trigger 之後到 cursor 的文字
export function refTriggerLength(editor: Editor, anchor: Point): number {
  const node = Editor.node(editor, anchor.path)[0]
  if (!Text.isText(node)) return 0
  const ch = node.text[anchor.offset]
  if (ch === '@') return 1
  if (ch === '[' && node.text[anchor.offset + 1] === '[') return 2
  return 0
}

export function computeRefFilter(
  editor: Editor,
  anchor: Point,
): Result {
  const sel = editor.selection
  if (!sel || !Range.isCollapsed(sel)) return { close: true }
  if (!Path.equals(anchor.path, sel.anchor.path)) return { close: true }
  const triggerLen = refTriggerLength(editor, anchor)
  if (triggerLen === 0) return { close: true }
  if (sel.anchor.offset < anchor.offset + triggerLen) {
    return { close: true }
  }
  const node = Editor.node(editor, anchor.path)[0]
  if (!Text.isText(node)) return { close: true }
  const queryText = node.text.slice(anchor.offset + triggerLen, sel.anchor.offset)
  // 空白 / 換行 / 結束 ]] 都關
  if (queryText.includes('\n') || queryText.includes(']') || queryText.includes(' ')) {
    return { close: true }
  }
  return { filter: queryText }
}
