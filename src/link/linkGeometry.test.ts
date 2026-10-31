import { describe, expect, it } from 'vitest'
import type { CardPlacement } from '../store/cardStore'
import { bezierBetween, bezierD, bezierPath, linkCurve, rectBoundary, resolveNodeBox } from './linkGeometry'

const box = { x: 100, y: 100, width: 200, height: 100 }

describe('rectBoundary', () => {
  it('目標在右邊就鎖東邊正中,左邊鎖西邊', () => {
    expect(rectBoundary(box, 900, 150)).toEqual({ x: 300, y: 150 })
    expect(rectBoundary(box, -900, 150)).toEqual({ x: 100, y: 150 })
  })
  it('目標偏上下就鎖南北邊正中', () => {
    expect(rectBoundary(box, 200, 900)).toEqual({ x: 200, y: 200 })
    expect(rectBoundary(box, 200, -900)).toEqual({ x: 200, y: 100 })
  })
  it('目標就在中心回中心', () => {
    expect(rectBoundary(box, 200, 150)).toEqual({ x: 200, y: 150 })
  })
})

describe('bezierBetween / bezierPath', () => {
  it('水平為主:控制點水平外推,偏移至少 40', () => {
    const b = bezierBetween(0, 0, 60, 10)
    expect(b.c1x).toBe(40)
    expect(b.c1y).toBe(0)
    expect(b.c2x).toBe(20)
    expect(b.c2y).toBe(10)
  })
  it('垂直為主:控制點垂直外推,偏移是距離一半', () => {
    const b = bezierBetween(0, 0, 10, 200)
    expect(b.c1y).toBe(100)
    expect(b.c2y).toBe(100)
    expect(b.c1x).toBe(0)
    expect(b.c2x).toBe(10)
  })
  it('path d 字串跟 LinkRenderer 原本的格式一字不差', () => {
    expect(bezierPath(0, 0, 60, 10)).toBe('M 0,0 C 40,0 20,10 60,10')
    expect(bezierD(bezierBetween(0, 0, 10, 200))).toBe('M 0,0 C 0,100 10,100 10,200')
  })
})

describe('linkCurve / resolveNodeBox', () => {
  it('兩卡左右相鄰:線從來源東邊出、收在目標西邊', () => {
    const b = linkCurve(box, { x: 600, y: 120, width: 200, height: 100 })
    expect([b.x1, b.y1]).toEqual([300, 150])
    expect([b.x2, b.y2]).toEqual([600, 170])
  })
  it('摺疊卡的端點用 42 高,section 端點用框本身', () => {
    const placements = new Map<string, CardPlacement>([
      ['c', { cardId: 'c', x: 0, y: 0, width: 480, height: 700, collapsed: true }],
    ])
    const sections = new Map([['s', { x: 10, y: 20, width: 300, height: 400 }]])
    expect(resolveNodeBox('c', 'card', placements, sections)).toEqual({ x: 0, y: 0, width: 480, height: 42 })
    expect(resolveNodeBox('s', 'section', placements, sections)).toEqual({ x: 10, y: 20, width: 300, height: 400 })
    expect(resolveNodeBox('nope', 'card', placements, sections)).toBeNull()
  })
})
