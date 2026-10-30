import { describe, expect, it } from 'vitest'
import { appendToNotes } from './appendToNotes'

describe('appendToNotes', () => {
  it('筆記卡:插在原文區前面,不掉進原文裡', () => {
    const md = [
      '# 標題',
      '- 第一條',
      '<details open data-topoi="source">',
      '<summary>原文</summary>',
      '',
      '一段原文',
      '',
      '</details>',
    ].join('\n')
    const out = appendToNotes(md, '講出來的話').split('\n')
    expect(out[2]).toBe('- 講出來的話')
    expect(out[3]).toBe('<details open data-topoi="source">')
  })

  it('舊卡的「原文」toggle 也認得', () => {
    const md = ['# 標題', '<details>', '<summary>原文</summary>', 'x', '</details>'].join('\n')
    expect(appendToNotes(md, '話').split('\n')[1]).toBe('- 話')
  })

  it('沒有原文區就接在最後', () => {
    expect(appendToNotes('# 標題\n內容\n\n', '話')).toBe('# 標題\n內容\n話')
  })
})
