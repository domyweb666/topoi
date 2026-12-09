import { describe, expect, it } from 'vitest'
import { pushDownMoves, type Box } from './pushDown'

// 線性掃描當空間索引:測的是推的規則,不是 rbush
function queryOf(boxes: Box[]) {
  return (minX: number, minY: number, maxX: number, maxY: number) =>
    boxes.filter((b) => b.x <= maxX && b.x + b.w >= minX && b.y <= maxY && b.y + b.h >= minY)
}
const box = (id: string, x: number, y: number, w = 300, h = 100): Box => ({ id, x, y, w, h })

describe('pushDownMoves', () => {
  it('長高蓋到正下方的卡就往下推,保留原本的間距', () => {
    const a = box('a', 0, 0)
    const b = box('b', 0, 110)
    expect(pushDownMoves(a, 124, queryOf([a, b]))).toEqual([{ id: 'b', y: 134 }])
  })
  it('原本間距比 16 大的,推完只留 16', () => {
    const a = box('a', 0, 0)
    const b = box('b', 0, 120)
    expect(pushDownMoves(a, 130, queryOf([a, b]))).toEqual([{ id: 'b', y: 146 }])
  })
  it('離得夠遠、長高後還沒碰到 16 的距離就不動', () => {
    const a = box('a', 0, 0)
    const b = box('b', 0, 200)
    expect(pushDownMoves(a, 124, queryOf([a, b]))).toEqual([])
  })
  it('一疊貼緊的卡連鎖往下推', () => {
    const a = box('a', 0, 0)
    const b = box('b', 0, 100)
    const c = box('c', 20, 200)
    expect(pushDownMoves(a, 124, queryOf([a, b, c]))).toEqual([
      { id: 'b', y: 124 },
      { id: 'c', y: 224 },
    ])
  })
  it('旁邊一欄(左右沒重疊)的卡不動', () => {
    const a = box('a', 0, 0)
    const side = box('side', 320, 100)
    expect(pushDownMoves(a, 150, queryOf([a, side]))).toEqual([])
  })
  it('長高前就疊在一起的卡不動,連鎖也不動它', () => {
    const a = box('a', 0, 0)
    const over = box('over', 50, 80)
    const b = box('b', 0, 100, 40)
    const moves = pushDownMoves(a, 130, queryOf([a, over, b]))
    expect(moves.find((m) => m.id === 'over')).toBeUndefined()
    expect(moves).toEqual([{ id: 'b', y: 130 }])
  })
  it('沒有長高(變矮或一樣)就什麼都不推', () => {
    const a = box('a', 0, 0)
    const b = box('b', 0, 100)
    expect(pushDownMoves(a, 100, queryOf([a, b]))).toEqual([])
    expect(pushDownMoves(a, 80, queryOf([a, b]))).toEqual([])
  })
})
