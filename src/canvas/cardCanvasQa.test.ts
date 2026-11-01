import { describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { getParsedLines } from './cardMarkdownParse'
import { qaStartIndex } from './cardCanvasQa'
import { blockMargins, QUESTION_ANSWER_H, QUESTION_PAD_Y } from './cardCanvasStyles'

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
  it('問題行解析成 question:頂層編號連號、子問題沒有編號、答過看 wikilink', () => {
    const lines = getParsedLines(card(MD))
    const qs = lines.filter((l) => l.kind === 'question')
    expect(qs.map((l) => l.numberedIndex)).toEqual([1, 2, undefined, 3])
    expect(qs.map((l) => l.checked)).toEqual([true, false, false, false])
    // wikilink 是問題底下的卡片小標籤,不在問題那行字裡
    expect(qs[0].spans.map((s) => s.text).join('')).toBe('消費者在買什麼')
    // 空問題照樣是一列(DOM 也畫圓章)
    expect(qs[3].spans).toHaveLength(0)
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
})
