import { describe, expect, it } from 'vitest'
import { appendLinkBullets, parseSuggestions, sourceText, type LinkSuggestion } from './linkSuggest'

const pick = (id: string, reason: string): LinkSuggestion => ({
  cardId: id,
  title: id,
  reason,
  strength: '強',
  checked: true,
})

describe('appendLinkBullets(把建議寫進筆記)', () => {
  it('插在原文區上方,吃掉尾端的空子彈與空行', () => {
    const md = ['# 標題', '- 筆記', '- ', '', '<details open data-topoi="source">', '<summary>原文</summary>', '', '原文', '', '</details>'].join('\n')
    expect(appendLinkBullets(md, [pick('abc', '同一個概念')])).toBe(
      ['# 標題', '- 筆記', '- ⤷ [[abc]]:同一個概念', '<details open data-topoi="source">', '<summary>原文</summary>', '', '原文', '', '</details>'].join('\n'),
    )
  })
  it('沒有原文區就接在最後', () => {
    expect(appendLinkBullets('# 標題\n- 筆記', [pick('a', 'r1'), pick('b', 'r2')])).toBe(
      '# 標題\n- 筆記\n- ⤷ [[a]]:r1\n- ⤷ [[b]]:r2',
    )
  })
  it('一般 toggle 不算原文區,建議接在它後面', () => {
    const md = ['# 標題', '<details open>', '<summary>補充</summary>', '- x', '</details>'].join('\n')
    expect(appendLinkBullets(md, [pick('a', 'r')])).toBe(md + '\n- ⤷ [[a]]:r')
  })
  it('沒勾任何建議就原樣回傳', () => {
    expect(appendLinkBullets('# t', [])).toBe('# t')
  })
})

describe('parseSuggestions(AI 回覆解析)', () => {
  it('吃得下 markdown 圍欄與前後廢話', () => {
    const raw = '好的,以下是結果:\n```json\n[{"id":"abc123","reason":"同一個概念","strength":"強"},{"id":"[def456]","reason":"例子","strength":"弱"}]\n```'
    expect(parseSuggestions(raw)).toEqual([
      { id: 'abc123', reason: '同一個概念', strength: '強' },
      { id: '[def456]', reason: '例子', strength: '中' },
    ])
  })
  it('壞 JSON 或非陣列回空', () => {
    expect(parseSuggestions('沒有相關卡片')).toEqual([])
    expect(parseSuggestions('[{"id": 1}]')).toEqual([])
  })
})

describe('sourceText(抽原文區文字給檢索用)', () => {
  it('只取原文區內容,外殼與筆記不算', () => {
    const md = ['# 標題', '- 筆記', '<details open data-topoi="source">', '<summary>原文</summary>', '', '第一段', '', '第二段', '</details>'].join('\n')
    expect(sourceText(md)).toBe('第一段\n第二段')
  })
  it('一般 toggle 不算原文', () => {
    const md = ['<details open>', '<summary>補充</summary>', '內容', '</details>'].join('\n')
    expect(sourceText(md)).toBe('')
  })
})
