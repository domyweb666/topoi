import { describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { getParsedLines } from './cardMarkdownParse'
import { qaStartIndex } from './cardCanvasQa'
import { blockMargins, collapseMargins, QUESTION_ANSWER_H, QUESTION_PAD_Y } from './cardCanvasStyles'

function card(md: string): Card {
  return { id: 'qa1', md, metadata: {}, createdAt: 0, updatedAt: 0 }
}

const MD = [
  '# 銷售的問題',
  '這組問題在問什麼',
  '- [?] 消費者在買什麼 [[abcdef123]]',
  '- [?] 價格怎麼決定',
  '  - [?] 子問題',
  '- [?] ',
].join('\n')

describe('遠景的問題行(2026-11-02)', () => {
  it('頂層問題解析成 question(編號連號、答過看 wikilink),縮排的是 subQuestion', () => {
    const lines = getParsedLines(card(MD))
    const qs = lines.filter((l) => l.kind === 'question')
    expect(qs.map((l) => l.numberedIndex)).toEqual([1, 2, 3])
    expect(qs.map((l) => l.checked)).toEqual([true, false, false])
    // wikilink 是問題底下的卡片小標籤,不在問題那行字裡;id 留著給小標籤讀標題
    expect(qs[0].spans.map((s) => s.text).join('')).toBe('消費者在買什麼')
    expect(qs[0].refs).toEqual(['abcdef123'])
    // 空問題照樣是一列(DOM 也畫圓章)
    expect(qs[2].spans).toHaveLength(0)
    const sub = lines.filter((l) => l.kind === 'subQuestion')
    expect(sub.map((l) => l.spans.map((s) => s.text).join(''))).toEqual(['子問題'])
  })

  it('模組從第一條頂層問題開始;開場那段不算', () => {
    const lines = getParsedLines(card(MD))
    const at = qaStartIndex(lines)
    expect(lines[at].kind).toBe('question')
    expect(lines.slice(0, at).some((l) => l.kind === 'question')).toBe(false)
    expect(qaStartIndex(getParsedLines(card('# 沒有問題\n- 子彈')))).toBe(-1)
  })

  it('列距是 DOM 的上下內距,答過的列多一列卡片小標籤', () => {
    const [answered, open] = getParsedLines(card(MD)).filter((l) => l.kind === 'question')
    expect(blockMargins(open, false)).toEqual({ top: 0, bottom: QUESTION_PAD_Y * 2 })
    expect(blockMargins(answered, false).bottom).toBe(QUESTION_PAD_Y * 2 + QUESTION_ANSWER_H)
  })

  it('子問題前後的距離照 DOM:問題→子 12+2、子→子 2+4+2、子→問題 2+4+12', () => {
    const lines = getParsedLines(card('- [?] 甲\n  - [?] 子一\n  - [?] 子二\n- [?] 乙'))
    const [q, s1, s2, q2] = lines
    const gap = (a: typeof q, b: typeof q) => collapseMargins(blockMargins(a, false).bottom, blockMargins(b, false).top)
    expect(gap(q, s1)).toBeCloseTo(14)
    expect(gap(s1, s2)).toBeCloseTo(8)
    expect(gap(s2, q2)).toBeCloseTo(18)
  })
})
