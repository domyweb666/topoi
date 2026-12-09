import { describe, expect, it } from 'vitest'
import type { Card, CardPlacement } from '../store/cardStore'
import { STALE_MS, SKIP_KEY, timeMachinePool } from './timeMachine'
import { excerptOf } from './timeMachineEncounter'

const NOW = 1_800_000_000_000

function board(rows: { id: string; age: number; skip?: boolean; placed?: boolean }[]) {
  const cards = new Map<string, Card>()
  const placements = new Map<string, CardPlacement>()
  for (const r of rows) {
    cards.set(r.id, {
      id: r.id,
      md: `# ${r.id}`,
      metadata: r.skip ? { [SKIP_KEY]: true } : {},
      createdAt: 0,
      updatedAt: NOW - r.age,
    })
    if (r.placed !== false) placements.set(r.id, { cardId: r.id, x: 0, y: 0, width: 280, height: 200 })
  }
  return { cards, placements }
}

describe('timeMachinePool', () => {
  it('只從 30 天以上沒動過的卡裡挑', () => {
    const { cards, placements } = board([
      { id: 'old', age: STALE_MS + 1 },
      { id: 'new', age: 1000 },
    ])
    expect(timeMachinePool(cards, placements, NOW)).toEqual(['old'])
  })

  it('標了「這張先別再翻到」的卡不進池子', () => {
    const { cards, placements } = board([
      { id: 'a', age: STALE_MS * 2 },
      { id: 'b', age: STALE_MS * 2, skip: true },
      { id: 'c', age: STALE_MS * 3 },
    ])
    expect(timeMachinePool(cards, placements, NOW).sort()).toEqual(['a', 'c'])
  })

  it('舊卡全被標掉時退回最舊的 20%,標過的照樣排除', () => {
    const { cards, placements } = board([
      { id: 'skipped', age: STALE_MS * 5, skip: true },
      { id: 'n1', age: 5000 },
      { id: 'n2', age: 4000 },
      { id: 'n3', age: 3000 },
    ])
    expect(timeMachinePool(cards, placements, NOW)).toEqual(['n1'])
  })

  it('全部都標掉就是空池子', () => {
    const { cards, placements } = board([{ id: 'a', age: STALE_MS * 2, skip: true }])
    expect(timeMachinePool(cards, placements, NOW)).toEqual([])
  })

  it('不在白板上的卡不挑;上一張不連抽', () => {
    const { cards, placements } = board([
      { id: 'a', age: STALE_MS * 2 },
      { id: 'b', age: STALE_MS * 2 },
      { id: 'lib', age: STALE_MS * 2, placed: false },
    ])
    expect(timeMachinePool(cards, placements, NOW, 'a')).toEqual(['b'])
  })
})

describe('excerptOf', () => {
  it('去掉標題行與 markdown 記號,接成一段', () => {
    const md = '# 慢就是快\n\n- 複利 **在於** 連續\n> 每天走一小步\n'
    expect(excerptOf(md, (id) => id)).toBe('複利 在於 連續 每天走一小步')
  })
})
