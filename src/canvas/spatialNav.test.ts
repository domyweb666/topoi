import { describe, expect, it } from 'vitest'
import { nearestInDirection, nearestToPoint, type NavBox } from './spatialNav'

// 480×320 的卡排成 2 行 × 3 列,間距 40
function grid(): NavBox[] {
  const out: NavBox[] = []
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++) out.push({ id: `r${r}c${c}`, x: c * 520, y: r * 360, width: 480, height: 320 })
  return out
}
const at = (id: string) => grid().find((b) => b.id === id)!

describe('nearestInDirection', () => {
  it('格狀:上下左右都走到相鄰那格', () => {
    expect(nearestInDirection(at('r0c1'), grid(), 'right')).toBe('r0c2')
    expect(nearestInDirection(at('r0c1'), grid(), 'left')).toBe('r0c0')
    expect(nearestInDirection(at('r0c1'), grid(), 'down')).toBe('r1c1')
    expect(nearestInDirection(at('r1c1'), grid(), 'up')).toBe('r0c1')
  })

  it('那個方向沒有卡就回 null(不繞回另一頭)', () => {
    expect(nearestInDirection(at('r0c2'), grid(), 'right')).toBeNull()
    expect(nearestInDirection(at('r0c0'), grid(), 'up')).toBeNull()
  })

  it('同一列遠一點的卡,贏過斜對角近一點的卡', () => {
    const from: NavBox = { id: 'a', x: 0, y: 0, width: 100, height: 100 }
    const sameRow: NavBox = { id: 'row', x: 400, y: 0, width: 100, height: 100 }
    const diagonal: NavBox = { id: 'diag', x: 150, y: 300, width: 100, height: 100 }
    expect(nearestInDirection(from, [sameRow, diagonal], 'right')).toBe('row')
  })

  it('直行排列往下走,不會跳到隔壁行', () => {
    const col = (id: string, x: number, y: number): NavBox => ({ id, x, y, width: 480, height: 200 })
    const boxes = [col('L1', 0, 0), col('L2', 0, 260), col('R1', 560, 120), col('R2', 560, 380)]
    expect(nearestInDirection(boxes[0], boxes, 'down')).toBe('L2')
  })
})

describe('nearestToPoint', () => {
  it('點落在卡裡就是那張,落在空白就挑最近的', () => {
    expect(nearestToPoint(600, 100, grid())).toBe('r0c1')
    expect(nearestToPoint(1600, 700, grid())).toBe('r1c2')
  })
})
