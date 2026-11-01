import { beforeEach, describe, expect, it } from 'vitest'
import type { CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import { NEIGHBOR_RANK, focusNeighbors, landmarkOrder, landmarkRank, pickLandmarks, type LandmarkCandidate } from './landmarks'
import type { Link } from '../link/linkStore'

// 卡片上下緣:預設給很矮的卡(上下就在中心附近),替代位置緊貼中間那格
const c = (id: string, rank: number, cx: number, cy: number): LandmarkCandidate => ({ id, rank, cx, cy, top: cy - 2, bottom: cy + 2 })
import { groupOfNode, isInsideOneGroup, resetCardGroupCache } from './cardGroupCache'

// 每個字 10px 寬的假標籤
const label = (text: string) => ({ lines: [text], w: text.length * 10 })

describe('landmarkRank', () => {
  it('照連入數排、0 的不算,同票照 id 排', () => {
    const rank = landmarkRank(new Map([['c', 2], ['a', 5], ['z', 0], ['b', 2]]))
    expect([...rank.entries()]).toEqual([['a', 0], ['b', 1], ['c', 2]])
  })

  it('沒連入的卡排在所有有連入的後面,名次固定', () => {
    const rank = landmarkRank(new Map([['a', 3]]))
    expect(landmarkOrder(rank, 'a')).toBe(0)
    expect(landmarkOrder(rank, 'x')).toBeGreaterThan(1e8)
    expect(landmarkOrder(rank, 'x')).toBe(landmarkOrder(rank, 'x'))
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
      c('low', 2, 100, 100),
      c('top', 0, 105, 102), // 跟 low 疊在一起,名次高的贏
      c('far', 1, 400, 300),
    ]
    const picked = pickLandmarks(cands, (id) => label(id))
    expect(picked.map((l) => l.id)).toEqual(['top', 'far'])
  })

  it('預設不設上限:擠得下的都放', () => {
    const cands: LandmarkCandidate[] = Array.from({ length: 50 }, (_, i) =>
      c(`c${i}`, i, (i % 10) * 200, Math.floor(i / 10) * 100),
    )
    expect(pickLandmarks(cands, label)).toHaveLength(50)
  })

  it('兩行的標籤比較高;中間撞了改放卡片正下方', () => {
    const two = () => ({ lines: ['第一行', '第二行'], w: 60 })
    const picked = pickLandmarks(
      [
        c('a', 0, 100, 100),
        c('b', 1, 100, 130), // 一行高 22,兩行高 38:放中間會撞到 a
      ],
      two,
    )
    expect(picked.map((l) => l.id)).toEqual(['a', 'b'])
    expect(picked[0].h).toBeGreaterThan(30)
    expect(picked[1].y).toBe(132 + 2) // b 的下緣 + 2
  })

  it('中間、上方、下方都撞才讓位', () => {
    const tall = (id: string, rank: number, cx: number, cy: number): LandmarkCandidate => ({
      id,
      rank,
      cx,
      cy,
      top: cy - 30,
      bottom: cy + 30,
    })
    const picked = pickLandmarks(
      [tall('a', 0, 100, 100), tall('b', 1, 100, 40), tall('c', 2, 100, 160), tall('x', 3, 100, 100)],
      label,
    )
    expect(picked.map((l) => l.id)).toEqual(['a', 'b', 'c'])
  })

  it('max 限制張數;沒標題的卡不佔名額', () => {
    const cands: LandmarkCandidate[] = Array.from({ length: 10 }, (_, i) => c(`c${i}`, i, i * 200, 0))
    const picked = pickLandmarks(cands, (id) => (id === 'c0' ? null : label(id)), 3)
    expect(picked.map((l) => l.id)).toEqual(['c1', 'c2', 'c3'])
  })

  it('標籤以卡片中心為中心', () => {
    const [l] = pickLandmarks([c('ab', 0, 100, 50)], label)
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

describe('focusNeighbors(2026-11-02)', () => {
  const link = (id: string, fromId: string, toId: string, extra: Partial<Link> = {}): Link => ({
    id, fromId, toId, type: 'manual', createdAt: 0, ...extra,
  })
  const index = (links: Link[]) => {
    const byNode = new Map<string, Set<string>>()
    for (const l of links) {
      for (const n of [l.fromId, l.toId]) {
        if (!byNode.has(n)) byNode.set(n, new Set())
        byNode.get(n)?.add(l.id)
      }
    }
    return { byNode, map: new Map(links.map((l) => [l.id, l])) }
  }

  it('連進來、連出去的卡都算鄰居,群組端點與自己不算', () => {
    const { byNode, map } = index([
      link('l1', 'a', 'b'),
      link('l2', 'c', 'a'),
      link('l3', 'a', 's1', { toKind: 'section' }),
      link('l4', 'x', 'y'),
    ])
    expect([...focusNeighbors(['a'], byNode, map)].sort()).toEqual(['b', 'c'])
    // 兩張互連的卡一起選:彼此不算對方的鄰居標籤(它們是焦點)
    expect([...focusNeighbors(['a', 'b'], byNode, map)].sort()).toEqual(['c'])
  })

  it('鄰居的名次排在最前,擠的時候別人讓位', () => {
    const placed = pickLandmarks(
      [c('top', 0, 100, 100), c('nb', NEIGHBOR_RANK, 105, 100)],
      (id) => label(id === 'top' ? '連入最多' : '鄰居'),
    )
    expect(placed[0].id).toBe('nb')
  })
})
