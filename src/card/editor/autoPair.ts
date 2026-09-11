import { Editor, Element as SlateElement, Range, Transforms } from 'slate'

// 括號自動成對(多米 2026-09-12):打「就變「」,游標停在中間。
//
// 三個小規則,跟一般編輯器的手感一致:
//   1. 打開括號 → 補上右括號,游標停在中間;有選取文字時把選取包起來
//   2. 打右括號、而游標右邊剛好就是那個右括號 → 跳過去,不重複插入
//   3. 空的一對之間按 Backspace → 一起刪掉
//
// 掛在 insertText 上而不是 keydown,是因為中文標點通常由輸入法送出來(compositionend
// 或 beforeinput),鍵盤事件裡看不到那個字;Slate 兩條路最後都會走 editor.insertText。
//
// ASCII 的 [ 刻意不收:它是 [[ 卡片引用的觸發鍵,自動補 ] 會把 [[query]] 搞亂。
// 反引號、單引號也不收 —— 英文的 don't / it's 打到一半被補上一個引號很煩。
const PAIRS: Record<string, string> = {
  '「': '」',
  '『': '』',
  '（': '）',
  '【': '】',
  '《': '》',
  '〈': '〉',
  '〔': '〕',
  '“': '”',
  '‘': '’',
  '(': ')',
  '{': '}',
  '"': '"',
}
const CLOSERS = new Set(Object.values(PAIRS))

function inCodeBlock(e: Editor): boolean {
  const entry = Editor.above(e, {
    match: (n) => SlateElement.isElement(n) && n.type === 'code-block',
  })
  return entry !== undefined
}

export function withAutoPair<T extends Editor>(e: T): T {
  const { insertText, deleteBackward } = e

  e.insertText = (text, options) => {
    const sel = e.selection
    if (!sel || text.length !== 1 || inCodeBlock(e)) {
      insertText(text, options)
      return
    }
    const close = PAIRS[text]

    // 1b. 有選取:把選取的文字包進括號,選取範圍保留在括號內
    if (close !== undefined && Range.isExpanded(sel)) {
      const [start, end] = Range.edges(sel)
      // 先插尾再插頭:同一個 text node 時,尾端先插不會動到頭的 offset
      Transforms.insertText(e, close, { at: end })
      Transforms.insertText(e, text, { at: start })
      const sameNode = start.path.join() === end.path.join()
      Transforms.select(e, {
        anchor: { path: start.path, offset: start.offset + 1 },
        focus: { path: end.path, offset: sameNode ? end.offset + 1 : end.offset },
      })
      return
    }

    // 2. 右括號跳過(" 同時是左右括號,先看這條:「""」中間再打 " 是跳出去,不是再開一對)
    if (CLOSERS.has(text) && Range.isCollapsed(sel)) {
      const after = Editor.after(e, sel.anchor, { unit: 'character' })
      if (after) {
        const next = Editor.string(e, { anchor: sel.anchor, focus: after })
        if (next === text) {
          Transforms.move(e, { distance: 1, unit: 'offset' })
          return
        }
      }
    }

    // 1a. 開括號:一次插一對,游標退回中間
    if (close !== undefined && Range.isCollapsed(sel)) {
      insertText(text + close, options)
      Transforms.move(e, { distance: 1, unit: 'offset', reverse: true })
      return
    }

    insertText(text, options)
  }

  // 3. 空的一對之間 Backspace → 兩個一起刪
  e.deleteBackward = (unit) => {
    const sel = e.selection
    if (unit === 'character' && sel && Range.isCollapsed(sel) && !inCodeBlock(e)) {
      const before = Editor.before(e, sel.anchor, { unit: 'character' })
      const after = Editor.after(e, sel.anchor, { unit: 'character' })
      if (before && after) {
        const prev = Editor.string(e, { anchor: before, focus: sel.anchor })
        const next = Editor.string(e, { anchor: sel.anchor, focus: after })
        if (prev.length === 1 && PAIRS[prev] === next) {
          Transforms.delete(e, { at: { anchor: before, focus: after } })
          return
        }
      }
    }
    deleteBackward(unit)
  }

  return e
}
