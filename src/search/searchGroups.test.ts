import { describe, expect, it } from 'vitest'
import {
  bodyOf,
  groupResults,
  nextGroupIndex,
  queryTerms,
  searchBody,
  snippetAround,
  splitHighlight,
} from './searchGroups'

describe('queryTerms', () => {
  it('拆空白、轉小寫、去重,長的排前面', () => {
    expect(queryTerms('  複利 ABC 複利 ', ['複利效應'])).toEqual(['複利效應', 'abc', '複利'])
  })
  it('空字串回空陣列', () => {
    expect(queryTerms('   ')).toEqual([])
  })
})

describe('bodyOf / searchBody', () => {
  const cards = [
    { id: 'a', md: '# 複利效應\n\n慢就是快' },
    { id: 'b', md: '# 長期主義\n\n時間站在你這邊的前提,是複利沒有被打斷' },
    { id: 'c', md: '# 讀書筆記\n\n知識也會複利,每天讀一點' },
  ]
  it('bodyOf 拿掉標題行', () => {
    expect(bodyOf('# 標題\n內文\n## 小標\n更多')).toBe('內文\n更多')
  })
  it('只比內文,標題命中不算', () => {
    expect(searchBody(cards, '複利', 10)).toEqual(['b', 'c'])
  })
  it('多詞要全部出現', () => {
    expect(searchBody(cards, '複利 每天', 10)).toEqual(['c'])
  })
  it('limit 截斷', () => {
    expect(searchBody(cards, '複利', 1)).toEqual(['b'])
  })
  it('大小寫不分', () => {
    expect(searchBody([{ id: 'x', md: 'Hello World' }], 'world', 10)).toEqual(['x'])
  })
})

describe('groupResults', () => {
  it('一張卡只留在第一組,語意依上限截斷', () => {
    const r = groupResults({
      titleIds: ['a', 'b'],
      bodyIds: ['b', 'c'],
      semantic: [
        { id: 'a', score: 0.9 },
        { id: 'd', score: 0.8 },
        { id: 'e', score: 0.7 },
        { id: 'f', score: 0.6 },
      ],
      semanticLimit: 2,
    })
    expect(r.title.map((x) => x.id)).toEqual(['a', 'b'])
    expect(r.body.map((x) => x.id)).toEqual(['c'])
    expect(r.semantic.map((x) => x.id)).toEqual(['d', 'e'])
    expect(r.semantic[0].score).toBe(0.8)
    expect(r.flat.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

describe('nextGroupIndex', () => {
  const r = groupResults({
    titleIds: ['a', 'b'],
    bodyIds: [],
    semantic: [{ id: 'c', score: 1 }, { id: 'd', score: 1 }],
    semanticLimit: 5,
  })
  it('Tab 跳到下一個有結果的組,空組略過', () => {
    expect(nextGroupIndex(r, 0, 1)).toBe(2)
    expect(nextGroupIndex(r, 1, 1)).toBe(2)
  })
  it('最後一組再按回到第一組', () => {
    expect(nextGroupIndex(r, 3, 1)).toBe(0)
  })
  it('Shift+Tab 往回', () => {
    expect(nextGroupIndex(r, 0, -1)).toBe(2)
    expect(nextGroupIndex(r, 3, -1)).toBe(0)
  })
  it('沒有結果時不動', () => {
    const empty = groupResults({ titleIds: [], bodyIds: [], semantic: [], semanticLimit: 5 })
    expect(nextGroupIndex(empty, 0, 1)).toBe(0)
  })
})

describe('splitHighlight', () => {
  it('切出命中段,不分大小寫', () => {
    expect(splitHighlight('Ab複利cd複利', ['複利', 'ab'])).toEqual([
      { text: 'Ab', hit: true },
      { text: '複利', hit: true },
      { text: 'cd', hit: false },
      { text: '複利', hit: true },
    ])
  })
  it('沒有詞就整段不標', () => {
    expect(splitHighlight('文字', [])).toEqual([{ text: '文字', hit: false }])
  })
  it('空字串回空', () => {
    expect(splitHighlight('', ['a'])).toEqual([])
  })
})

describe('snippetAround', () => {
  const long = '一'.repeat(50) + '複利' + '二'.repeat(50)
  it('命中在後面時,前後加省略號並包住命中字', () => {
    const s = snippetAround(long, ['複利'], 20)
    expect(s.startsWith('…')).toBe(true)
    expect(s.endsWith('…')).toBe(true)
    expect(s).toContain('複利')
  })
  it('沒命中取開頭', () => {
    expect(snippetAround(long, ['沒有'], 10)).toBe('一'.repeat(10) + '…')
  })
  it('夠短就原樣', () => {
    expect(snippetAround('短句', ['短'], 10)).toBe('短句')
  })
})
