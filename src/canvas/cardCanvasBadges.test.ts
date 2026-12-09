import { describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { CARD_FOOT_H, cardFootH, linkCountsFor, qaStatsOf, stampBadgeFor, topBadgeFor } from './cardCanvasBadges'
import { useLinkStore } from '../link/linkStore'

function card(id: string, md: string): Card {
  return { id, md, metadata: {}, createdAt: 0, updatedAt: 0 }
}

describe('topBadgeFor', () => {
  it('問題集卡:答了幾題 / 共幾題', () => {
    // 已答 = 行內有指向卡片的 wikilink(id 至少 6 碼,questionSet 的 WIKILINK_RE)
    const c = card('q', '# 問題\n\n- [?] 一 [[abc123]]\n- [?] 二\n- [?] 三')
    expect(topBadgeFor(c)?.text).toBe('問題集 1/3')
  })
  it('有原文區但三樣缺一的筆記卡是草稿', () => {
    const c = card('d', '# 標題\n\n<details open data-topoi="source">\n<summary>原文</summary>\n\n</details>')
    expect(topBadgeFor(c)?.text).toBe('草稿')
  })
  it('一般卡沒有角標', () => {
    expect(topBadgeFor(card('p', '# 標題\n\n- 一條筆記'))).toBeNull()
  })
  it('同一個 Card 物件的統計只算一次', () => {
    const c = card('q2', '- [?] 問')
    expect(qaStatsOf(c)).toBe(qaStatsOf(c))
  })
})

describe('linkCountsFor', () => {
  it('有連結才有,分成連進來與連出去(取代 ↩ n 角標)', () => {
    useLinkStore.getState().hydrate([
      { id: 'l1', fromId: 'a', toId: 'b', type: 'manual', createdAt: 0 },
      { id: 'l2', fromId: 'c', toId: 'b', type: 'manual', createdAt: 0 },
      { id: 'l3', fromId: 'b', toId: 'd', type: 'manual', createdAt: 0 },
    ])
    expect(linkCountsFor(card('b', 'x'))).toEqual({ inbound: 2, outbound: 1 })
    expect(linkCountsFor(card('a', 'x'))).toEqual({ inbound: 0, outbound: 1 })
    expect(linkCountsFor(card('z', 'x'))).toBeNull()
  })
})

describe('stampBadgeFor', () => {
  it('有盧曼編號才印章', () => {
    expect(stampBadgeFor({ ...card('s', 'x'), luhmannId: '21/3d1' })?.text).toBe('21/3d1')
    expect(stampBadgeFor(card('s2', 'x'))).toBeNull()
    expect(stampBadgeFor({ ...card('s3', 'x'), luhmannId: '  ' })).toBeNull()
  })
})

describe('cardFootH', () => {
  it('有標籤或連結才有頁腳那一列,兩樣都沒有的卡不長高', () => {
    useLinkStore.getState().hydrate([{ id: 'l1', fromId: 'f1', toId: 'f2', type: 'manual', createdAt: 0 }])
    expect(cardFootH(card('f1', 'x'))).toBe(CARD_FOOT_H)
    expect(cardFootH(card('f2', 'x'))).toBe(CARD_FOOT_H)
    expect(cardFootH({ ...card('f3', 'x'), metadata: { tags: ['a'] } })).toBe(CARD_FOOT_H)
    expect(cardFootH(card('f4', 'x'))).toBe(0)
  })
})
