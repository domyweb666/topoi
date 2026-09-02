import { describe, expect, it } from 'vitest'
import { readingOrder, type OrderBox } from './readingOrder'

// 卡片預設 480×320,這裡用同量級的框
function box(id: string, x: number, y: number, w = 480, h = 320): OrderBox {
  return { id, x, y, width: w, height: h }
}

describe('readingOrder(XY-cut 版面閱讀順序)', () => {
  it('單一直行:由上往下', () => {
    const order = readingOrder([box('c', 0, 800), box('a', 0, 0), box('b', 0, 400)])
    expect(order).toEqual(['a', 'b', 'c'])
  })

  it('兩直行且 y 交錯:先讀完左行再讀右行(舊的 y→x 排會左右跳)', () => {
    // 左行 y = 0 / 500 / 1000;右行 y = 250 / 750(故意插在左行卡片中間)
    const order = readingOrder([
      box('L1', 0, 0), box('L2', 0, 500), box('L3', 0, 1000),
      box('R1', 700, 250), box('R2', 700, 750),
    ])
    expect(order).toEqual(['L1', 'L2', 'L3', 'R1', 'R2'])
  })

  it('上下兩區(橫向空白帶比直向寬):先讀完上面整區', () => {
    const order = readingOrder([
      box('T1', 0, 0), box('T2', 520, 0),
      box('B1', 0, 900), box('B2', 520, 900),
    ])
    // 直向空白帶 40px(< MIN_GAP 之外也比橫向的 580 窄)→ 先橫切成上下兩列
    expect(order).toEqual(['T1', 'T2', 'B1', 'B2'])
  })

  it('框互相重疊(找不到空白帶):退回 y→x', () => {
    const order = readingOrder([
      box('b', 100, 50), box('a', 0, 0), box('c', 50, 50),
    ])
    expect(order).toEqual(['a', 'c', 'b'])
  })

  it('單張 / 空集合不炸', () => {
    expect(readingOrder([box('only', 5, 5)])).toEqual(['only'])
    expect(readingOrder([])).toEqual([])
  })

  it('每張卡都只出現一次', () => {
    const boxes = Array.from({ length: 40 }, (_, i) =>
      box(`c${i}`, (i % 5) * 700, Math.floor(i / 5) * 500),
    )
    const order = readingOrder(boxes)
    expect(order).toHaveLength(40)
    expect(new Set(order).size).toBe(40)
  })
})
