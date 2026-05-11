import { describe, expect, it } from 'vitest'
import { findMatches, rangeEquals } from './findMatches'
import type { ParagraphElement } from '../markdown'

const p = (text: string): ParagraphElement => ({
  type: 'paragraph',
  children: [{ text }],
})

describe('findMatches', () => {
  it('empty query → 空陣列', () => {
    expect(findMatches([p('hello world')], '')).toEqual([])
  })

  it('找出單一命中', () => {
    const matches = findMatches([p('hello world')], 'world')
    expect(matches).toHaveLength(1)
    expect(matches[0].anchor.offset).toBe(6)
    expect(matches[0].focus.offset).toBe(11)
  })

  it('大小寫不敏感', () => {
    const matches = findMatches([p('Hello WORLD')], 'world')
    expect(matches).toHaveLength(1)
    expect(matches[0].anchor.offset).toBe(6)
  })

  it('一行多個命中', () => {
    const matches = findMatches([p('aaa bbb aaa ccc aaa')], 'aaa')
    expect(matches).toHaveLength(3)
    expect(matches.map((m) => m.anchor.offset)).toEqual([0, 8, 16])
  })

  it('跨多個 block 命中', () => {
    const matches = findMatches([p('foo'), p('foofoo'), p('bar')], 'foo')
    expect(matches).toHaveLength(3)
    expect(matches[0].anchor.path).toEqual([0, 0])
    expect(matches[1].anchor.path).toEqual([1, 0])
    expect(matches[2].anchor.path).toEqual([1, 0])
    expect(matches[2].anchor.offset).toBe(3)
  })

  it('沒命中 → 空', () => {
    expect(findMatches([p('hello')], 'xyz')).toEqual([])
  })
})

describe('rangeEquals', () => {
  it('完全相同 → true', () => {
    const r = {
      anchor: { path: [0, 0], offset: 3 },
      focus: { path: [0, 0], offset: 6 },
    }
    expect(rangeEquals(r, { ...r })).toBe(true)
  })

  it('offset 不同 → false', () => {
    expect(
      rangeEquals(
        { anchor: { path: [0, 0], offset: 3 }, focus: { path: [0, 0], offset: 6 } },
        { anchor: { path: [0, 0], offset: 3 }, focus: { path: [0, 0], offset: 7 } },
      ),
    ).toBe(false)
  })

  it('path 不同 → false', () => {
    expect(
      rangeEquals(
        { anchor: { path: [0, 0], offset: 3 }, focus: { path: [0, 0], offset: 6 } },
        { anchor: { path: [1, 0], offset: 3 }, focus: { path: [1, 0], offset: 6 } },
      ),
    ).toBe(false)
  })
})
