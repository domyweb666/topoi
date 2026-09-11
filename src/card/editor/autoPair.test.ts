import { describe, expect, it } from 'vitest'
import { createEditor, Editor, Node, Transforms } from 'slate'
import { withAutoPair } from './autoPair'

// 純 Slate 模型測試(不掛 React):打字 / 退格走 editor.insertText / deleteBackward,
// 跟真實輸入(含輸入法 compositionend)最後走的是同一條路

function make(text = '', offset = text.length) {
  const e = withAutoPair(createEditor())
  e.children = [{ type: 'paragraph', children: [{ text }] }]
  Transforms.select(e, { path: [0, 0], offset })
  return e
}
const str = (e: Editor) => Node.string(e.children[0])
const caret = (e: Editor) => e.selection?.anchor.offset

describe('withAutoPair(括號自動成對)', () => {
  it('打「補上」,游標停中間', () => {
    const e = make('前')
    e.insertText('「')
    expect(str(e)).toBe('前「」')
    expect(caret(e)).toBe(2)
  })
  it('中文全形與 ASCII 一起收:（【《〈“ ( { "', () => {
    for (const [o, c] of [['（', '）'], ['【', '】'], ['《', '》'], ['〈', '〉'], ['“', '”'], ['(', ')'], ['{', '}'], ['"', '"']]) {
      const e = make()
      e.insertText(o)
      expect(str(e)).toBe(o + c)
      expect(caret(e)).toBe(1)
    }
  })
  it('在一對中間打右括號 → 跳過去,不重複', () => {
    const e = make('「」', 1)
    e.insertText('」')
    expect(str(e)).toBe('「」')
    expect(caret(e)).toBe(2)
  })
  it('"" 中間再打 " 是跳出去,不是再開一對', () => {
    const e = make('""', 1)
    e.insertText('"')
    expect(str(e)).toBe('""')
    expect(caret(e)).toBe(2)
  })
  it('空的一對之間 Backspace 兩個一起刪', () => {
    const e = make('a「」b', 2)
    e.deleteBackward('character')
    expect(str(e)).toBe('ab')
    expect(caret(e)).toBe(1)
  })
  it('一對之間有字時 Backspace 只刪一個字', () => {
    const e = make('「字」', 2)
    e.deleteBackward('character')
    expect(str(e)).toBe('「」')
  })
  it('有選取:把選取包起來,選取保留在括號內', () => {
    const e = make('把這段包起來')
    Transforms.select(e, { anchor: { path: [0, 0], offset: 1 }, focus: { path: [0, 0], offset: 3 } })
    e.insertText('《')
    expect(str(e)).toBe('把《這段》包起來')
    expect(e.selection?.anchor.offset).toBe(2)
    expect(e.selection?.focus.offset).toBe(4)
  })
  it('[ 不成對(它是 [[ 卡片引用的觸發鍵)', () => {
    const e = make()
    e.insertText('[')
    expect(str(e)).toBe('[')
  })
  it('code block 內不成對', () => {
    const e = withAutoPair(createEditor())
    e.children = [{ type: 'code-block', children: [{ text: '' }] }]
    Transforms.select(e, { path: [0, 0], offset: 0 })
    e.insertText('(')
    expect(Node.string(e.children[0])).toBe('(')
  })
  it('多字元一次插入(貼上)不處理', () => {
    const e = make()
    e.insertText('「「')
    expect(str(e)).toBe('「「')
  })
})
