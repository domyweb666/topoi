import { Editor, Element as SlateElement, Transforms } from 'slate'
import type { Point } from 'slate'
import type { SlashItem } from '../SlashMenu'

// 套用 slash 選的項目:刪除 /filter 字、設 block 類型
// 抽出成純函式,讓 CardEditor 主檔少一層巢狀。
export function applySlashItem(
  editor: Editor,
  slash: Point,
  item: SlashItem,
) {
  const sel = editor.selection
  if (!sel) return
  // 從 / 到目前游標的範圍 = / 加上 filter 字
  Transforms.select(editor, { anchor: slash, focus: sel.anchor })
  Transforms.delete(editor)
  const blockMatch = (n: unknown) =>
    SlateElement.isElement(n) && Editor.isBlock(editor, n)
  if (item.type === 'todo-item') {
    Transforms.setNodes(editor, { type: 'todo-item', checked: false }, { match: blockMatch })
  } else if (item.type === 'table') {
    // table 是 void block,要插入新節點而不是 setNodes
    // 預設 3×3 GFM 模板
    const template = [
      '|  |  |  |',
      '|---|---|---|',
      '|  |  |  |',
      '|  |  |  |',
    ].join('\n')
    Transforms.insertNodes(editor, {
      type: 'table',
      raw: template,
      children: [{ text: '' }],
    })
  } else {
    Transforms.setNodes(editor, { type: item.type }, { match: blockMatch })
    // 從 todo-item 切到別種時,清掉殘留的 checked 欄位避免型別污染
    Transforms.unsetNodes(editor, 'checked', { match: blockMatch })
  }
}

// 套用 wikilink 選的卡片:刪除 [[query 文字 → 插入 card-ref void
export function applyCardRefHit(
  editor: Editor,
  anchor: Point,
  hitId: string,
) {
  const sel = editor.selection
  if (!sel) return
  Transforms.select(editor, { anchor, focus: sel.anchor })
  Transforms.delete(editor)
  Transforms.insertNodes(editor, {
    type: 'card-ref',
    targetId: hitId,
    children: [{ text: '' }],
  })
  // 移到 card-ref 之後一格,避免游標停在 void 內
  Transforms.move(editor, { distance: 1, unit: 'offset' })
}
