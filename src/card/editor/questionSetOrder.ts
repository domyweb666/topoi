import { useEffect } from 'react'
import type { Descendant, Editor } from 'slate'
import { Editor as SlateEditor, Transforms } from 'slate'
import type { CardboxElement } from '../markdown'
import { firstMisplacedQuestion, questionGroups } from '../questionSet'

// 問題集卡的「問答兩格」(2026-10-31 多米選 A 案):
// 還沒答的問題在上格,答過的(行內有指向卡片的連結)自動移到下格。
// 資料仍是同一份 markdown、同一個順序規則 —— 「已答的排在後面」—— 所以預覽與編輯
// 看到的是同一個順序,不用另外存分組。
//
// 移動發生在 Slate 的 value commit 之後(effect):使用者剛選完 [[卡片]],那一條就
// 往下掉到已答區,游標跟著節點走(Transforms.moveNodes 會一起轉換 selection)。
// 一次只搬一組(問題 + 底下縮排的子項),搬完 onChange 再來一輪,直到順序對了為止;
// 順序規則保證這個過程會收斂(每輪都少一個錯位)。

export function reorderQuestions(editor: Editor): boolean {
  const groups = questionGroups(editor.children as CardboxElement[])
  if (!groups) return false
  const move = firstMisplacedQuestion(groups)
  if (!move) return false
  const len = move.from.end - move.from.start
  SlateEditor.withoutNormalizing(editor, () => {
    // 來源在目標後面:搬走第 k 個後,來源其餘節點索引不變(前面的往後補了一格),
    // 目標位置則往後走一格,所以兩邊都用 +k
    for (let k = 0; k < len; k++) {
      Transforms.moveNodes(editor, { at: [move.from.start + k], to: [move.toStart + k] })
    }
  })
  return true
}

export function useQuestionSetOrder(
  editor: Editor,
  value: Descendant[],
  isComposing: () => boolean,
) {
  useEffect(() => {
    // IME 組字中資料模型還沒定,不搬
    if (isComposing()) return
    reorderQuestions(editor)
  }, [editor, value, isComposing])
}
