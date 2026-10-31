import { describe, expect, it } from 'vitest'
import {
  isQuestionSet,
  questionStats,
  newQuestionSetMd,
  questionNumber,
  answerQuestionInMd,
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

  it('解析出來的是 question-item 不是 todo(包在 question-set 容器裡,2026-11-01)', () => {
    const nodes = mdToSlate('- [?] 問題')
    expect(nodes[0].type).toBe('question-set')
    const set = nodes[0] as { children: { type: string }[] }
    expect(set.children[0].type).toBe('question-item')
  })
})


describe('問題模組:編號與拖線作答', () => {
  const q = (text: string, indent = 0) => ({ type: 'question-item', indent, children: [{ text }] })
  const p = (text: string) => ({ type: 'paragraph', children: [{ text }] })

  it('編號只數頂層問題,縮排的子問題是 0', () => {
    const blocks = [p('開場'), q('a'), q('a-1', 1), q('b'), p('x'), q('c')]
    expect([1, 2, 3, 5].map((i) => questionNumber(blocks, i))).toEqual([1, 0, 2, 3])
    expect(questionNumber(blocks, 0)).toBe(0)
  })

  it('answerQuestionInMd 接在第 n 條問題尾巴,已有同一張就不重複', () => {
    const md = ['# 主題', '- [?] 第一', '  - [?] 子問題', '- [?] 第二', '- 普通子彈'].join('\n')
    const out = answerQuestionInMd(md, 2, 'abc123def')
    expect(out.split('\n')[3]).toBe('- [?] 第二 [[abc123def]]')
    expect(answerQuestionInMd(out, 2, 'abc123def')).toBe(out)
    expect(answerQuestionInMd(md, 9, 'abc123def')).toBe(md)
    // 一題可以接多張卡:再拉一張是累加,不是換掉
    expect(answerQuestionInMd(out, 2, 'zzz999yyy').split('\n')[3]).toBe('- [?] 第二 [[abc123def]] [[zzz999yyy]]')
  })
})
