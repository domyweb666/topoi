import { describe, expect, it } from 'vitest'
import { rangeIds } from './librarySelection'
import { gridDropPositions } from './dragToCanvas'

describe('rangeIds', () => {
  const list = ['a', 'b', 'c', 'd', 'e']

  it('往下框一段', () => {
    expect(rangeIds(list, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('往上框一段 — 順序照清單,不照點擊方向', () => {
    expect(rangeIds(list, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('anchor 不在清單裡(被搜尋濾掉了)只選目標那張', () => {
    expect(rangeIds(list, 'zz', 'c')).toEqual(['c'])
  })
})

describe('gridDropPositions', () => {
  it('一張就落在游標中心', () => {
    expect(gridDropPositions(1, 1000, 500)).toEqual([{ x: 760, y: 340 }])
  })

  it('多張排成方陣,整塊以游標為中心', () => {
    const spots = gridDropPositions(4, 0, 0)
    expect(spots).toHaveLength(4)
    // 2×2:左右兩欄對稱、上下兩列對稱
    expect(spots[0].x + spots[1].x).toBe(-480)
    expect(spots[0].y).toBe(spots[1].y)
    expect(spots[2].y - spots[0].y).toBe(360)
  })

  it('張數不滿一列也不會算出 NaN', () => {
    for (const n of [2, 3, 5, 7, 10]) {
      for (const s of gridDropPositions(n, 0, 0)) {
        expect(Number.isFinite(s.x)).toBe(true)
        expect(Number.isFinite(s.y)).toBe(true)
      }
    }
  })
})
