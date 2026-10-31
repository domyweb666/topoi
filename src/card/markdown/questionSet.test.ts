import { describe, expect, it } from 'vitest'
import { parse } from './parser'
import { serialize } from './serializer'
import type { QuestionSetElement } from './types'

// 問題模組容器(2026-11-01):markdown 沒有自己的語法,parser 把第一條問題起的區塊收進
// question-set,serializer 攤平寫回去 —— 落地檔要跟沒有容器時一字不差
describe('question-set 容器', () => {
  it('第一條問題起到卡尾收進一個容器,原文區留在頂層', () => {
    const md = [
      '# 主題',
      '開場',
      '- [?] 問一',
      '  - 補充',
      '段落夾在中間',
      '- [?] 問二 [[abcdef12]]',
      '<details open data-topoi="source">',
      '<summary>原文</summary>',
      '',
      '原文內容',
      '',
      '</details>',
    ].join('\n')
    const blocks = parse(md)
    expect(blocks.map((b) => b.type)).toEqual(['heading-1', 'paragraph', 'question-set', 'source'])
    const set = blocks[2] as QuestionSetElement
    expect(set.children.map((b) => b.type)).toEqual([
      'question-item',
      'list-item',
      'paragraph',
      'question-item',
    ])
  })

  it('round-trip 一字不差', () => {
    const md = ['# 主題', '', '- [?] 問一', '- [?] 問二 [[abcdef12]]', '  - 子問題'].join('\n')
    expect(serialize(parse(md))).toBe(md)
  })

  it('沒有問題的卡不包容器;details 裡的問題行也不包', () => {
    expect(parse('# 標題\n- 一般子彈').map((b) => b.type)).toEqual(['heading-1', 'list-item'])
    const inToggle = parse('<details open>\n<summary>t</summary>\n\n- [?] 問\n\n</details>')
    expect(inToggle).toHaveLength(1)
    expect(inToggle[0].type).toBe('toggle')
  })
})
