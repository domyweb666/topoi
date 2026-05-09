import { Editor, Text, createEditor } from 'slate'
import type { Point } from 'slate'
import { withReact } from 'slate-react'
import { withHistory } from 'slate-history'
import { withMarkdownShortcuts } from '../markdownShortcuts'

export type SlashCallbacks = {
  onSlashTyped: (anchor: Point, domRect: DOMRect | null) => void
  onWikilinkOpen: (anchorBeforeBrackets: Point, domRect: DOMRect | null) => void
}

// 建立並擴充 editor:
// - table = void block;card-ref = inline void(紫色 chip)
// - 攔截 insertText:`/` 觸發 slash menu;`[[` 觸發 wikilink menu
// 為什麼用 callback ref:editor 在 useMemo 裡只建一次,但 React state setter 每次 render 都新的,
// 透過 ref 讓 plugin 內呼叫到最新 setter。
export function createCardEditor(callbacksRef: { current: SlashCallbacks }) {
  const e = withMarkdownShortcuts(withHistory(withReact(createEditor())))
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
      callbacksRef.current.onSlashTyped(slashPoint, getDomRect())
      return
    }
    // [[ 觸發卡片搜尋(只在第二個 [ 進來且前一個字也是 [)
    if (text === '[' && sel.anchor.offset >= 2) {
      const node = Editor.node(e, sel.anchor.path)[0]
      if (
        Text.isText(node) &&
        node.text.slice(sel.anchor.offset - 2, sel.anchor.offset) === '[['
      ) {
        const anchorBeforeBrackets: Point = {
          path: sel.anchor.path,
          offset: sel.anchor.offset - 2,
        }
        callbacksRef.current.onWikilinkOpen(anchorBeforeBrackets, getDomRect())
      }
    }
    // @ 觸發卡片提及 — 跟 [[ 共用 CardRefMenu。anchor 指向 @ 本身,後續打字
    // 累進 query;選中後刪掉 @<query> 換成 card-ref void node
    if (text === '@' && sel.anchor.offset >= 1) {
      const anchorBeforeAt: Point = {
        path: sel.anchor.path,
        offset: sel.anchor.offset - 1,
      }
      callbacksRef.current.onWikilinkOpen(anchorBeforeAt, getDomRect())
    }
  }
  return e
}
