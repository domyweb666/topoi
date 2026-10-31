import { describe, expect, it } from 'vitest'
import {
  isQuestionSet,
  questionStats,
  newQuestionSetMd,
  questionGroups,
  firstMisplacedQuestion,
  partitionQuestionCard,
} from './questionSet'
import { mdToSlate, slateToMd } from './markdown'

describe('questionStats', () => {
  it('有 wikilink 的問題算已回答', () => {
    const md = [
      '# 卡片盒筆記法',
      '- [?] 盧曼怎麼決定一張卡要不要拆?',
      '- [?] 為什麼編號不能用分類? [[abc123def]]',
      '- 這是普通子彈,不算問題',
      '- [ ] 這是 todo,不算問題',
    ].join('\n')
    expect(questionStats(md)).toEqual({ total: 2, answered: 1 })
    expect(isQuestionSet(md)).toBe(true)
  })

  it('沒有問題行的卡不是問題集', () => {
    expect(isQuestionSet('# 標題\n- 一般筆記')).toBe(false)
    expect(questionStats('# 標題')).toEqual({ total: 0, answered: 0 })
  })

  it('縮排的問題也算', () => {
    expect(questionStats('  - [?] 子問題').total).toBe(1)
  })
})

describe('question-item round-trip', () => {
  it('md → slate → md 不走樣', () => {
    const md = ['# 主題', '- [?] 問題一', '  - [?] 子問題 [[abc123def]]'].join('\n')
    expect(slateToMd(mdToSlate(md))).toBe(md)
  })

  it('模板本身也能 round-trip', () => {
    const md = newQuestionSetMd()
    expect(slateToMd(mdToSlate(md))).toBe(md)
  })

  it('解析出來的是 question-item 不是 todo', () => {
    const nodes = mdToSlate('- [?] 問題')
    expect(nodes[0].type).toBe('question-item')
  })
})

describe('問答兩格:分組與排序', () => {
  const q = (text: string, answered = false, indent = 0) => ({
    type: 'question-item',
    indent,
    children: answered
      ? [{ text }, { type: 'card-ref', targetId: 'abc123def', children: [{ text: '' }] }, { text: '' }]
      : [{ text }],
  })
  const li = (text: string, indent = 1) => ({ type: 'list-item', indent, children: [{ text }] })
  const p = (text: string) => ({ type: 'paragraph', children: [{ text }] })
  const h1 = { type: 'heading-1', children: [{ text: '主題' }] }

  it('子項跟著父問題同一組', () => {
    const groups = questionGroups([h1, q('a'), li('a-1'), li('a-2'), q('b', true)])
    expect(groups).toEqual([
      { start: 1, end: 4, answered: false },
      { start: 4, end: 5, answered: true },
    ])
  })

  it('問題之間夾段落就不搬', () => {
    expect(questionGroups([q('a', true), p('x'), q('b')])).toBeNull()
    expect(questionGroups([h1, p('沒有問題')])).toBeNull()
  })

  it('答過的後面還有沒答的 → 把沒答的搬到答過的前面', () => {
    const groups = questionGroups([h1, q('a', true), q('b', true), q('c'), li('c-1'), q('d', true)])!
    expect(firstMisplacedQuestion(groups)).toEqual({
      from: { start: 3, end: 5, answered: false },
      toStart: 1,
    })
    expect(firstMisplacedQuestion(questionGroups([q('a'), q('b', true)])!)).toBeNull()
    expect(firstMisplacedQuestion(questionGroups([q('a'), q('b')])!)).toBeNull()
  })

  it('預覽分區:開場段落、沒答、答過、其餘', () => {
    const part = partitionQuestionCard([h1, p('開場'), q('a', true), li('a-1'), q('b'), p('尾巴')])
    expect(part).toEqual({ title: 0, intro: [1], open: [4], answered: [2, 3], rest: [5] })
  })
})
