import { describe, expect, it } from 'vitest'
import { isQuestionSet, questionStats, newQuestionSetMd } from './questionSet'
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
