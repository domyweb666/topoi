import { describe, expect, it } from 'vitest'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import { lastWriteSpot, layoutPlaces, sectionCardCounts, visibleCenter, writeSpotLabel } from './placeLabels'
import { placeLabelAlpha } from './placeZoom'

const sec = (id: string, x: number, y: number, w: number, h: number): Section => ({
  id,
  label: id,
  x,
  y,
  width: w,
  height: h,
  color: 'x',
  createdAt: 0,
})
const pl = (id: string, x: number, y: number): CardPlacement => ({ cardId: id, x, y, width: 100, height: 100 })
const card = (id: string, updatedAt: number, metadata: Card['metadata'] = {}): Card => ({
  id,
  md: id,
  metadata,
  createdAt: 0,
  updatedAt,
})

describe('placeLabelAlpha', () => {
  it('20% 以下全亮、25% 以上不畫、中間淡入', () => {
    expect(placeLabelAlpha(0.05)).toBe(1)
    expect(placeLabelAlpha(0.2)).toBe(1)
    expect(placeLabelAlpha(0.25)).toBe(0)
    expect(placeLabelAlpha(0.5)).toBe(0)
    expect(placeLabelAlpha(0.225)).toBeCloseTo(0.5)
  })
})

describe('sectionCardCounts', () => {
  it('卡片中心落在框內才算,大框套小框兩邊都算', () => {
    const sections = new Map([
      ['big', sec('big', 0, 0, 1000, 1000)],
      ['small', sec('small', 0, 0, 300, 300)],
    ])
    const placements = new Map([
      ['a', pl('a', 50, 50)], // 中心 100,100:兩個框都在
      ['b', pl('b', 600, 600)], // 只在大框
      ['c', pl('c', 960, 960)], // 中心 1010:框外
    ])
    const counts = sectionCardCounts(sections, placements)
    expect(counts.get('big')).toBe(2)
    expect(counts.get('small')).toBe(1)
  })
})

describe('layoutPlaces', () => {
  it('撞到時留大群組、跳過小群組', () => {
    const placed = layoutPlaces([
      { id: 'small', area: 10, cx: 110, cy: 100, w: 120 },
      { id: 'big', area: 100, cx: 100, cy: 100, w: 120 },
      { id: 'far', area: 5, cx: 600, cy: 100, w: 120 },
    ])
    expect([...placed.keys()].sort()).toEqual(['big', 'far'])
  })

  it('碰到圖釘頭就往下挪一格,不直接消失', () => {
    const placed = layoutPlaces([{ id: 'a', area: 1, cx: 100, cy: 100, w: 120 }], [{ x: 90, y: 80, w: 22, h: 28 }])
    expect(placed.get('a')?.y).toBeGreaterThan(108)
  })
})

describe('visibleCenter', () => {
  it('整塊在螢幕上取正中央,超出螢幕就取看得到那段的中央', () => {
    expect(visibleCenter(100, 200, 0, 1000, 50)).toBe(200)
    expect(visibleCenter(-1000, 1600, 0, 1000, 50)).toBe(325)
    expect(visibleCenter(-5000, 20000, 64, 936, 15)).toBe(500)
  })
})

describe('lastWriteSpot', () => {
  const day = new Date(2026, 11, 9, 15).getTime()
  it('最新那張的位置,同一天、在附近的才算進張數', () => {
    const cards = new Map([
      ['latest', card('latest', day)],
      ['near', card('near', day - 3600_000)],
      ['farAway', card('farAway', day - 3600_000)],
      ['older', card('older', day - 3 * 86400_000)],
    ])
    const placements = new Map([
      ['latest', pl('latest', 0, 0)],
      ['near', pl('near', 300, 0)],
      ['farAway', pl('farAway', 9000, 0)],
      ['older', pl('older', 100, 0)],
    ])
    expect(lastWriteSpot(cards, placements)).toEqual({ cx: 50, cy: 50, count: 2, ts: day })
  })

  it('標了時光機別再翻到的卡不算寫卡', () => {
    const cards = new Map([
      ['skipped', card('skipped', day + 1000, { timeMachineSkip: true })],
      ['real', card('real', day)],
    ])
    const placements = new Map([
      ['skipped', pl('skipped', 5000, 5000)],
      ['real', pl('real', 0, 0)],
    ])
    expect(lastWriteSpot(cards, placements)?.cx).toBe(50)
  })

  it('今天 / 昨天 / 上次', () => {
    const spot = { cx: 0, cy: 0, count: 4, ts: day }
    expect(writeSpotLabel(spot, day + 3600_000)).toBe('你今天在這裡寫了 4 張')
    expect(writeSpotLabel(spot, day + 86400_000)).toBe('你昨天在這裡寫了 4 張')
    expect(writeSpotLabel(spot, day + 5 * 86400_000)).toBe('你上次在這裡寫了 4 張')
  })
})
