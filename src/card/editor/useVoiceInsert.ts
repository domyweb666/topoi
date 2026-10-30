import { useEffect } from 'react'
import { Editor, Element as SlateElement, Transforms } from 'slate'
import { ReactEditor } from 'slate-react'
import {
  registerActiveEditorInsert,
  unregisterActiveEditorInsert,
} from '../../store/editingStore'

// 讓語音輸入能把轉好的文字插進這張卡(2026-10-31)。
// 外面的工具列拿不到這個 editor 實例,照關窗 flush 的老規矩註冊進 editingStore。
//
// 有游標 → 插在游標處(使用者點哪裡就進哪裡,原文區也行)。
// 沒游標 → 在筆記區最後新開一行,不要掉進原文區(文件最末就是原文區裡面)。
export function useVoiceInsert(cardId: string, editor: Editor) {
  useEffect(() => {
    const insert = (text: string) => {
      try {
        ReactEditor.focus(editor)
        if (editor.selection) {
          Transforms.insertText(editor, text)
          return
        }
        const srcIdx = editor.children.findIndex(
          (n) => SlateElement.isElement(n) && n.type === 'source',
        )
        const at = srcIdx >= 0 ? srcIdx : editor.children.length
        Transforms.insertNodes(
          editor,
          srcIdx >= 0
            ? { type: 'list-item', indent: 0, children: [{ text }] }
            : { type: 'paragraph', children: [{ text }] },
          { at: [at] },
        )
        Transforms.select(editor, Editor.end(editor, [at]))
      } catch {
        // 卡片可能在這一幀被卸載,忽略
      }
    }
    registerActiveEditorInsert(cardId, insert)
    return () => unregisterActiveEditorInsert(insert)
  }, [cardId, editor])
}
