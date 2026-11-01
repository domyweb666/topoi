import { beforeEach, describe, expect, it } from 'vitest'
import type { CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import { landmarkRank, pickLandmarks, type LandmarkCandidate } from './landmarks'
import { groupOfNode, isInsideOneGroup, resetCardGroupCache } from './cardGroupCache'

// 每個字 10px 寬的假標籤
const label = (text: string) => ({ text, w: text.length * 10 })

describe('landmarkRank', () => {
  it('照連入數排、0 的不算,同票照 id 排', () => {
    const rank = landmarkRank(new Map([['c', 2], ['a', 5], ['z', 0], ['b', 2]]))
    expect([...rank.entries()]).toEqual([['a', 0], ['b', 1], ['c', 2]])
  })

  it('同一份 Map 直接回快取,換新 Map 才重排', () => {
    const m = new Map([['a', 1]])
    expect(landmarkRank(m)).toBe(landmarkRank(m))
    expect(landmarkRank(new Map([['b', 1]])).has('b')).toBe(true)
  })
})

describe('pickLandmarks', () => {
  it('照名次挑,跟已放的標籤重疊就跳過', () => {
    const cands: LandmarkCandidate[] = [
      { id: 'low', rank: 2, cx: 100, cy: 100 },
      { id: 'top', rank: 0, cx: 105, cy: 102 }, // 跟 low 疊在一起,名次高的贏
      { id: 'far', rank: 1, cx: 400, cy: 300 },
    ]
    const picked = pickLandmarks(cands, (id) => label(id))
    expect(picked.map((l) => l.id)).toEqual(['top', 'far'])
  })

  it('最多 max 張;沒標題的卡不佔名額', () => {
    const cands: LandmarkCandidate[] = Array.from({ length: 10 }, (_, i) => ({
      id: `c${i}`,
      rank: i,
      cx: i * 200,
      cy: 0,
    }))
    const picked = pickLandmarks(cands, (id) => (id === 'c0' ? null : label(id)), 3)
    expect(picked.map((l) => l.id)).toEqual(['c1', 'c2', 'c3'])
  })

  it('標籤以卡片中心為中心', () => {
    const [l] = pickLandmarks([{ id: 'ab', rank: 0, cx: 100, cy: 50 }], label)
    expect(l.x + l.w / 2).toBe(100)
    expect(l.y + l.h / 2).toBe(50)
  })
})

describe('cardGroupCache', () => {
  const place = (cardId: string, x: number, y: number): CardPlacement => ({ cardId, x, y, width: 100, height: 100 })
  const sec = (id: string, x: number, y: number, w: number, h: number): Section => ({
    id,
    label: id,
    x,
    y,
    width: w,
    height: h,
    color: '#ccc',
    createdAt: 0,
  })
  beforeEach(() => resetCardGroupCache())

  it('看卡片中心點;重疊的群組取小的;群組本身屬於自己', () => {
    const sections = new Map([
      ['big', sec('big', 0, 0, 2000, 2000)],
      ['small', sec('small', 0, 0, 500, 500)],
    ])
    const placements = new Map([
      ['a', place('a', 100, 100)],
      ['b', place('b', 1000, 1000)],
      ['c', place('c', 5000, 5000)],
    ])
    expect(groupOfNode('a', placements, sections)).toBe('small')
    expect(groupOfNode('b', placements, sections)).toBe('big')
    expect(groupOfNode('c', placements, sections)).toBe(null)
    expect(groupOfNode('big', placements, sections)).toBe('big')
  })

  it('同群組是內部線;散卡之間、跨群組都不是', () => {
    const sections = new Map([
      ['s1', sec('s1', 0, 0, 1000, 1000)],
      ['s2', sec('s2', 2000, 0, 1000, 1000)],
    ])
    const placements = new Map([
      ['a', place('a', 100, 100)],
      ['b', place('b', 500, 500)],
      ['c', place('c', 2100, 100)],
      ['x', place('x', 9000, 0)],
      ['y', place('y', 9500, 0)],
    ])
    expect(isInsideOneGroup('a', 'b', placements, sections)).toBe(true)
    expect(isInsideOneGroup('a', 's1', placements, sections)).toBe(true)
    expect(isInsideOneGroup('a', 'c', placements, sections)).toBe(false)
    expect(isInsideOneGroup('x', 'y', placements, sections)).toBe(false)
  })

  it('卡片搬家(新的 placement 物件)會重算,同一份就用快取', () => {
    const sections = new Map([['s1', sec('s1', 0, 0, 1000, 1000)]])
    const p1 = new Map([['a', place('a', 100, 100)]])
    expect(groupOfNode('a', p1, sections)).toBe('s1')
    const p2 = new Map([['a', place('a', 5000, 5000)]])
    expect(groupOfNode('a', p2, sections)).toBe(null)
  })
})
