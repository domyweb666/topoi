import { describe, it, expect } from 'vitest'
import { parseModelList } from './modelList'

// parseModelList 要吃各家端點回傳的差異:OpenAI 的 { data: [...] }、少數的裸陣列、
// 有沒有 created、有沒有重複。解析錯的後果是使用者看到空清單或亂序,得手動打字。

describe('parseModelList', () => {
  it('吃 OpenAI 形狀的 { data: [...] }', () => {
    const json = { object: 'list', data: [{ id: 'a' }, { id: 'b' }] }
    expect(parseModelList(json)).toEqual(['a', 'b'])
  })

  it('吃直接回裸陣列的端點', () => {
    expect(parseModelList([{ id: 'a' }, { id: 'b' }])).toEqual(['a', 'b'])
  })

  it('吃只有字串 id 的陣列', () => {
    expect(parseModelList(['a', 'b'])).toEqual(['a', 'b'])
  })

  it('有 created 就排新→舊(OpenAI 不保證回傳順序)', () => {
    const json = {
      data: [
        { id: 'old', created: 100 },
        { id: 'new', created: 300 },
        { id: 'mid', created: 200 },
      ],
    }
    expect(parseModelList(json)).toEqual(['new', 'mid', 'old'])
  })

  it('沒有 created 的維持端點原順序,並排在有 created 的後面', () => {
    const json = {
      data: [{ id: 'x' }, { id: 'dated', created: 100 }, { id: 'y' }],
    }
    expect(parseModelList(json)).toEqual(['dated', 'x', 'y'])
  })

  it('全部沒有 created 就完全不動順序', () => {
    const json = { data: [{ id: 'c' }, { id: 'a' }, { id: 'b' }] }
    expect(parseModelList(json)).toEqual(['c', 'a', 'b'])
  })

  it('去重複 id,保留第一次出現的位置', () => {
    const json = { data: [{ id: 'a' }, { id: 'a' }, { id: 'b' }] }
    expect(parseModelList(json)).toEqual(['a', 'b'])
  })

  it('略過壞掉的項目(沒有 id、id 不是字串、空字串)', () => {
    const json = { data: [{ id: 'ok' }, {}, { id: 42 }, { id: '  ' }, null] }
    expect(parseModelList(json)).toEqual(['ok'])
  })

  it('id 兩端空白會被 trim', () => {
    expect(parseModelList({ data: [{ id: '  spaced  ' }] })).toEqual(['spaced'])
  })

  it('形狀完全不對就回空陣列(讓呼叫端退回手填)', () => {
    expect(parseModelList(null)).toEqual([])
    expect(parseModelList({})).toEqual([])
    expect(parseModelList({ data: 'nope' })).toEqual([])
    expect(parseModelList('nope')).toEqual([])
  })

  it('created 不是有限數字時當成沒有 created', () => {
    const json = {
      data: [
        { id: 'nan', created: Number.NaN },
        { id: 'dated', created: 100 },
      ],
    }
    expect(parseModelList(json)).toEqual(['dated', 'nan'])
  })
})
