import { describe, expect, it } from 'vitest'
import { noteStatus } from './noteStatus'
import { DEFAULT_CARD_TEMPLATE } from './cardTemplate'

const src = (body: string) =>
  ['<details open data-topoi="source">', '<summary>原文</summary>', '', body, '', '</details>'].join('\n')

describe('noteStatus(筆記卡完成度)', () => {
  it('新開的空模板是草稿', () => {
    expect(noteStatus(DEFAULT_CARD_TEMPLATE)).toBe('draft')
  })
  it('三區都有字才算完成', () => {
    expect(noteStatus(['# 標題', '- 筆記', src('原文')].join('\n'))).toBe('done')
  })
  it('缺任何一樣都是草稿', () => {
    expect(noteStatus(['# ', '- 筆記', src('原文')].join('\n'))).toBe('draft')
    expect(noteStatus(['# 標題', '- ', src('原文')].join('\n'))).toBe('draft')
    expect(noteStatus(['# 標題', '- 筆記', src('')].join('\n'))).toBe('draft')
  })
  it('沒有原文區的卡不套判定', () => {
    expect(noteStatus('# 標題\n- 筆記')).toBeNull()
    expect(noteStatus('')).toBeNull()
  })
  it('手做的舊 toggle(summary 是「原文」)也認得', () => {
    const md = ['# 標題', '- 筆記', '<details>', '<summary>原文</summary>', '內容', '</details>'].join('\n')
    expect(noteStatus(md)).toBe('done')
  })
  it('一般 toggle 裡的子彈算筆記,不算原文', () => {
    const md = ['# 標題', '<details open>', '<summary>補充</summary>', '- 筆記', '</details>', src('原文')].join('\n')
    expect(noteStatus(md)).toBe('done')
  })
  it('編號清單與待辦也算筆記', () => {
    expect(noteStatus(['# 標題', '1. 筆記', src('原文')].join('\n'))).toBe('done')
    expect(noteStatus(['# 標題', '- [ ] 筆記', src('原文')].join('\n'))).toBe('done')
  })
})
