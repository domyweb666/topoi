import { describe, expect, it } from 'vitest'
import { readableMd } from './readable'
import { DEFAULT_CARD_TEMPLATE } from '../cardTemplate'

const titleOf = (id: string) => (id === 'target-card' ? '第一性原理' : '未知卡片')
const withSource = (head: string, source: string) =>
  [head, '<details open data-topoi="source">', '<summary>原文</summary>', '', source, '', '</details>'].join('\n')

describe('readableMd(預覽文字)', () => {
  it('不露出原文區的標籤,也不帶原文內容', () => {
    const out = readableMd(withSource('# 間隔重複\n- 隔幾天再看一次', '書上的一段話'), titleOf)
    expect(out).toBe('# 間隔重複\n- 隔幾天再看一次')
  })

  it('引用換成目標卡標題', () => {
    expect(readableMd('相關:[[target-card]] 再看', titleOf)).toBe('相關:第一性原理 再看')
  })

  it('目標卡不存在時不露出 id', () => {
    expect(readableMd('相關:[[deleted-card]]', titleOf)).toBe('相關:未知卡片')
  })

  it('沒達到 parser 條件的 [[短字]] 是一般文字,照原樣', () => {
    expect(readableMd('陣列 [[1]] 的寫法', titleOf)).toBe('陣列 [[1]] 的寫法')
  })

  it('筆記區空白、只有原文時改拿原文內容,一樣不露標籤', () => {
    const out = readableMd(withSource('# \n- ', '書上的一段話'), titleOf)
    expect(out).toContain('書上的一段話')
    expect(out).not.toMatch(/details|summary|原文/)
  })

  it('全新的筆記卡範本不留下任何標籤', () => {
    expect(readableMd(DEFAULT_CARD_TEMPLATE, titleOf)).not.toMatch(/details|summary|data-topoi/)
  })
})
