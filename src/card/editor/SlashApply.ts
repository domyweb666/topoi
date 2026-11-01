import { Editor, Element as SlateElement, Transforms } from 'slate'
import type { Point } from 'slate'
import type { SlashItem } from '../slashItems'
import { appToast } from '../../app/dialogStore'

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
  // 符號項目:插字就好,不動 block 類型。走 Transforms(低階 op)不走 editor.insertText,
  // 才不會被 autoPair 再補一次右括號
  if (item.insert !== undefined) {
    Transforms.insertText(editor, item.insert)
    if (item.caretBack) {
      Transforms.move(editor, { distance: item.caretBack, unit: 'offset', reverse: true })
    }
    return
  }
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
  } else if (item.type === 'divider') {
    // void block:插入節點,再補一個空 paragraph 讓游標有地方落
    Transforms.insertNodes(editor, { type: 'divider', children: [{ text: '' }] })
    Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] })
  } else if (item.type === 'source') {
    // 原文區是 block 容器,跟 toggle 一樣不能 setNodes 硬轉,要換掉整個節點
    if (isInsideToggle(editor)) {
      appToast('原文區不支援巢狀,請先把游標移到外面', 'error')
      return
    }
    const ancestor = Editor.above(editor, { match: blockMatch })
    if (ancestor) {
      const [, path] = ancestor
      Transforms.removeNodes(editor, { at: path })
      Transforms.insertNodes(
        editor,
        {
          type: 'source',
          collapsed: false,
          children: [{ type: 'paragraph', children: [{ text: '' }] }],
        },
        { at: path },
      )
      Transforms.select(editor, Editor.start(editor, [...path, 0]))
    }
  } else if (item.type === 'toggle') {
    // 巢狀防護:游標若已在 toggle 內,拒絕再插一個
    if (isInsideToggle(editor)) {
      appToast('摺疊清單裡不能再放摺疊清單。先把游標移到摺疊清單外面,再插入一次。', 'error')
      return
    }
    // 不能直接 setNodes 把 paragraph 改 type='toggle',children 結構會壞掉
    // 改成:找到當前 block 的 path,移除它,在原位插入完整 toggle 結構
    const ancestor = Editor.above(editor, { match: blockMatch })
    if (ancestor) {
      const [, path] = ancestor
      Transforms.removeNodes(editor, { at: path })
      Transforms.insertNodes(
        editor,
        {
          type: 'toggle',
          collapsed: false,
          children: [
            { type: 'toggle-summary', children: [{ text: '' }] },
            { type: 'paragraph', children: [{ text: '' }] },
          ],
        },
        { at: path },
      )
      // 游標移到 summary 開頭(toggle 的第 0 個 child = toggle-summary)
      Transforms.select(editor, Editor.start(editor, [...path, 0]))
    }
  } else if (item.type !== undefined) {
    Transforms.setNodes(editor, { type: item.type }, { match: blockMatch })
    // 從 todo-item 切到別種時,清掉殘留的 checked 欄位避免型別污染
    Transforms.unsetNodes(editor, 'checked', { match: blockMatch })
  }
}

// 檢查當前 selection 是否落在某個 toggle / 原文區容器內(用於阻擋巢狀)
function isInsideToggle(editor: Editor): boolean {
  const sel = editor.selection
  if (!sel) return false
  for (const [node] of Editor.levels(editor, { at: sel.anchor.path })) {
    if (SlateElement.isElement(node) && (node.type === 'toggle' || node.type === 'source')) {
      return true
    }
  }
  return false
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
