import { Editor, Element as SlateElement, Node as SlateNode, Transforms, Text, createEditor } from 'slate'
import type { Descendant, Point } from 'slate'
import { withReact } from 'slate-react'
import { withHistory } from 'slate-history'
import { withMarkdownShortcuts } from '../markdownShortcuts'
import { withAutoPair } from './autoPair'
import { mdToSlate } from '../markdown'
import type { QuestionSetElement } from '../markdown'
import { htmlToMd } from './htmlToMd'

export type SlashCallbacks = {
  onSlashTyped: (anchor: Point, domRect: DOMRect | null) => void
  onWikilinkOpen: (anchorBeforeBrackets: Point, domRect: DOMRect | null) => void
}

// 建立 editor + 回傳 setCallbacks:editor 只建一次,但 React state setter 每次
// render 都是新的,CardEditor 在 effect 裡用 setCallbacks 換上最新 setter。
// 不讓 React 元件直接摸容器:render 期間把 ref 交給外部函式、或改 useState 值,
// 都會被 react-hooks 的 refs / immutability 規則擋下
export function createCardEditorSetup() {
  const callbacksRef: { current: SlashCallbacks } = {
    current: { onSlashTyped: () => {}, onWikilinkOpen: () => {} },
  }
  return {
    editor: createCardEditor(callbacksRef),
    setCallbacks(cb: SlashCallbacks) {
      callbacksRef.current = cb
    },
  }
}

// 建立並擴充 editor:
// - table = void block;card-ref = inline void(紫色 chip)
// - 攔截 insertText:`/` 觸發 slash menu;`[[` 觸發 wikilink menu
function createCardEditor(callbacksRef: { current: SlashCallbacks }) {
  const e = withMarkdownShortcuts(withAutoPair(withHistory(withReact(createEditor()))))
  const { isVoid, isInline, normalizeNode } = e
  e.isVoid = (n) =>
    n.type === 'table' || n.type === 'card-ref' || n.type === 'divider' ? true : isVoid(n)
  e.isInline = (n) =>
    n.type === 'card-ref' || n.type === 'link' ? true : isInline(n)
  // Toggle 結構保護:
  // 1. toggle 一定要至少 2 個 children(summary + 至少一個 body block)
  // 2. toggle 第一個 child 必須是 toggle-summary;若不是,把 summary 補回去
  // 3. toggle 內不准巢狀 toggle(降級為 paragraph)
  // 4. toggle-summary 不能在頂層出現(包成 toggle 或降級 paragraph)
  e.normalizeNode = (entry) => {
    const [node, path] = entry
    if (SlateElement.isElement(node) && node.type === 'toggle') {
      // 結構修補:確保 children[0] 是 toggle-summary
      const firstChild = node.children[0]
      if (!firstChild || !SlateElement.isElement(firstChild) || firstChild.type !== 'toggle-summary') {
        Transforms.insertNodes(
          e,
          { type: 'toggle-summary', children: [{ text: '' }] },
          { at: [...path, 0] },
        )
        return
      }
      // 結構修補:body 至少要 1 個 block(toggle.children.length >= 2)
      if (node.children.length < 2) {
        Transforms.insertNodes(
          e,
          { type: 'paragraph', children: [{ text: '' }] },
          { at: [...path, 1] },
        )
        return
      }
      // 巢狀防護:body 內若有 toggle,降級成 paragraph
      for (let i = 1; i < node.children.length; i++) {
        const c = node.children[i]
        if (SlateElement.isElement(c) && c.type === 'toggle') {
          Transforms.setNodes(e, { type: 'paragraph' }, { at: [...path, i] })
          return
        }
      }
    }
    // 原文區:body 至少要 1 個 block(不然 Slate normalize 會出問題),
    // 且內部不准再放 toggle / 原文區(巢狀降級成 paragraph)
    if (SlateElement.isElement(node) && node.type === 'source') {
      if (node.children.length === 0) {
        Transforms.insertNodes(
          e,
          { type: 'paragraph', children: [{ text: '' }] },
          { at: [...path, 0] },
        )
        return
      }
      for (let i = 0; i < node.children.length; i++) {
        const c = node.children[i]
        if (SlateElement.isElement(c) && (c.type === 'toggle' || c.type === 'source')) {
          Transforms.setNodes(e, { type: 'paragraph' }, { at: [...path, i] })
          return
        }
      }
    }
    // 問題模組(question-set,2026-11-01)的結構規則:
    // 1. 頂層的問題不能裸露:已有容器就搬進去(放在最前面),沒有就就地包一個;
    //    之後規則 2 會把它後面的區塊一塊一塊收進來
    // 2. 容器永遠是最後一塊(原文區除外):排在它後面的區塊搬進容器尾巴
    // 3. 容器裡一條問題都不剩 → 拆掉容器,卡片退回普通卡;空容器直接移除
    // 4. 容器裡不准再放容器(攤平)/ 原文區(抬到頂層)
    if (Editor.isEditor(node)) {
      const kids = node.children
      const setIdx = kids.findIndex((n) => SlateElement.isElement(n) && n.type === 'question-set')
      for (let i = 0; i < kids.length; i++) {
        const c = kids[i]
        if (!SlateElement.isElement(c) || c.type !== 'question-item') continue
        if (setIdx < 0) {
          Transforms.wrapNodes(e, { type: 'question-set', children: [] }, { at: [i] })
        } else if (i < setIdx) {
          Transforms.moveNodes(e, { at: [i], to: [setIdx - 1, 0] })
        } else {
          const set = kids[setIdx] as QuestionSetElement
          Transforms.moveNodes(e, { at: [i], to: [setIdx, set.children.length] })
        }
        return
      }
      if (setIdx >= 0) {
        for (let i = setIdx + 1; i < kids.length; i++) {
          const c = kids[i]
          if (SlateElement.isElement(c) && c.type === 'source') continue
          const set = kids[setIdx] as QuestionSetElement
          Transforms.moveNodes(e, { at: [i], to: [setIdx, set.children.length] })
          return
        }
      }
    }
    if (SlateElement.isElement(node) && node.type === 'question-set') {
      const blocks = node.children.filter((c) => SlateElement.isElement(c))
      if (blocks.length === 0) {
        Transforms.removeNodes(e, { at: path })
        return
      }
      for (let i = 0; i < node.children.length; i++) {
        const c = node.children[i]
        if (!SlateElement.isElement(c)) continue
        if (c.type === 'question-set') {
          Transforms.unwrapNodes(e, { at: [...path, i] })
          return
        }
        if (c.type === 'source') {
          Transforms.liftNodes(e, { at: [...path, i] })
          return
        }
      }
      if (!blocks.some((c) => c.type === 'question-item')) {
        Transforms.unwrapNodes(e, { at: path })
        return
      }
    }
    // toggle-summary 不應出現在頂層或非 toggle 內 → 改成 paragraph
    if (
      SlateElement.isElement(node) &&
      node.type === 'toggle-summary' &&
      path.length > 0
    ) {
      const parent = SlateNode.parent(e, path)
      if (!SlateElement.isElement(parent) || parent.type !== 'toggle') {
        Transforms.setNodes(e, { type: 'paragraph' }, { at: path })
        return
      }
    }
    normalizeNode(entry)
  }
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
  // 貼上處理:HTML → 走 htmlToMd → mdToSlate → insertFragment;
  // 純 URL → 包成 link inline;其餘走 Slate 預設純文字
  const { insertData } = e
  e.insertData = (data) => {
    const html = data.getData('text/html')
    const text = data.getData('text/plain')
    // 1. 純 URL → link inline
    const trimmed = text.trim()
    if (
      !html &&
      trimmed &&
      /^https?:\/\/\S+$/.test(trimmed) &&
      !/\s/.test(trimmed)
    ) {
      Transforms.insertNodes(e, {
        type: 'link',
        url: trimmed,
        children: [{ text: trimmed }],
      })
      Transforms.move(e, { distance: 1, unit: 'offset' })
      return
    }
    // 2. HTML(且不是 Slate 自己 fragment,Slate 內部 copy 會塞 data-slate-fragment)
    if (html && !data.types.includes('application/x-slate-fragment')) {
      try {
        const md = htmlToMd(html)
        if (md) {
          const nodes = mdToSlate(md) as Descendant[]
          if (nodes.length > 0) {
            Transforms.insertFragment(e, nodes)
            return
          }
        }
      } catch {
        // 失敗就 fallback 預設行為
      }
    }
    insertData(data)
  }
  return e
}
