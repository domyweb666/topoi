import { describe, expect, it } from 'vitest'
import { stripSourceSections } from './stripSource'
import { parse } from './parser'
import { serialize } from './serializer'
import { DEFAULT_CARD_TEMPLATE } from '../cardTemplate'

describe('stripSourceSections(剝掉原文區)', () => {
  it('拿掉 toggle 整塊與分隔線,只留筆記', () => {
    const md = [
      '# 操縱者不會發生',
      '',
      '- 有非常多人實踐普遍謬誤',
      '- 這些人試圖「利用」他人',
      '',
      '---',
      '',
      '<details>',
      '<summary>原文</summary>',
      '',
      '令人驚訝的是,很少有人停下來意識到這一點。',
      '',
      '</details>',
    ].join('\n')
    expect(stripSourceSections(md)).toBe(
      ['# 操縱者不會發生', '', '- 有非常多人實踐普遍謬誤', '- 這些人試圖「利用」他人'].join('\n'),
    )
  })

  it('展開中的 toggle 一樣算原文區', () => {
    const md = ['- 筆記', '<details open>', '<summary>原文</summary>', '原文內容', '</details>'].join('\n')
    expect(stripSourceSections(md)).toBe('- 筆記')
  })

  it('沒有原文區的卡原樣不動', () => {
    const md = ['# 標題', '', '- 一', '- 二'].join('\n')
    expect(stripSourceSections(md)).toBe(md)
  })

  it('code fence 內的 --- 不會被當分隔線吃掉', () => {
    const md = ['```', 'a', '---', 'b', '```'].join('\n')
    expect(stripSourceSections(md)).toBe(md)
  })

  it('預設模板剝完只剩標題與子彈', () => {
    // 模板的空標題保留原樣(`# `),尾端的空子彈由整體 trim 收掉
    expect(stripSourceSections(DEFAULT_CARD_TEMPLATE)).toBe(['# ', '', '-'].join('\n'))
  })
})

describe('divider block', () => {
  it('--- 解析成 divider void block,序列化寫回 ---', () => {
    const blocks = parse(['- 上面', '---', '- 下面'].join('\n'))
    expect(blocks.map((b) => b.type)).toEqual(['list-item', 'divider', 'list-item'])
    expect(serialize(blocks)).toBe(['- 上面', '---', '- 下面'].join('\n'))
  })

  it('GFM 表格的對齊行不會被誤判成 divider', () => {
    const blocks = parse(['| a | b |', '|---|---|', '| 1 | 2 |'].join('\n'))
    expect(blocks.map((b) => b.type)).toEqual(['table'])
  })

  it('預設模板 round-trip 不變形', () => {
    const blocks = parse(DEFAULT_CARD_TEMPLATE)
    expect(blocks.map((b) => b.type)).toEqual([
      'heading-1', 'paragraph', 'list-item', 'paragraph', 'divider', 'paragraph', 'toggle',
    ])
    const toggle = blocks[6]
    expect(toggle.type === 'toggle' && toggle.collapsed).toBe(false)
  })
})
