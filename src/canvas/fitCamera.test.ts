import { describe, expect, it } from 'vitest'
import { cardBounds, fitCamera } from './fitCamera'

const vp = { left: 0, top: 52, width: 1280, height: 748 }

describe('cardBounds', () => {
  it('沒有卡片回 null', () => {
    expect(cardBounds([])).toBeNull()
  })

  it('取所有 placement 的外框', () => {
    const b = cardBounds([
      { cardId: 'a', x: 100, y: 200, width: 480, height: 320 },
      { cardId: 'b', x: -50, y: 900, width: 100, height: 100 },
    ])
    expect(b).toEqual({ minX: -50, minY: 200, maxX: 580, maxY: 1000 })
  })
})

describe('fitCamera', () => {
  it('內容塞得下:zoom 封頂 1,卡片範圍置中在可見區', () => {
    const cam = fitCamera({ minX: 0, minY: 0, maxX: 400, maxY: 300 }, vp)
    expect(cam.zoom).toBe(1)
    // 範圍中心 (200,150) 要落在可見區中心 (640, 52 + 374)
    expect(cam.x + 200 * cam.zoom).toBeCloseTo(640)
    expect(cam.y + 150 * cam.zoom).toBeCloseTo(426)
  })

  it('內容塞不下:縮小到剛好塞進去(含 padding)', () => {
    const cam = fitCamera({ minX: 0, minY: 0, maxX: 4000, maxY: 1000 }, vp, { padding: 40 })
    // 寬向限制:(1280 - 80) / 4000 = 0.3
    expect(cam.zoom).toBe(0.3)
    expect(cam.x).toBeCloseTo(640 - 2000 * 0.3)
  })

  it('內容大到超過 minZoom:停在 minZoom,仍然置中', () => {
    const cam = fitCamera({ minX: 0, minY: 0, maxX: 100000, maxY: 100000 }, vp, { minZoom: 0.05 })
    expect(cam.zoom).toBe(0.05)
    expect(cam.x + 50000 * 0.05).toBeCloseTo(640)
  })

  it('歡迎卡四張(0..1180 × 0..720)在 800×600 視窗裡整組看得到', () => {
    const cam = fitCamera({ minX: 0, minY: 0, maxX: 1180, maxY: 720 }, { left: 0, top: 52, width: 800, height: 548 })
    expect(cam.zoom).toBeLessThan(1)
    // 左上角與右下角都要在可見區內
    expect(cam.x).toBeGreaterThanOrEqual(0)
    expect(cam.y).toBeGreaterThanOrEqual(52)
    expect(cam.x + 1180 * cam.zoom).toBeLessThanOrEqual(800)
    expect(cam.y + 720 * cam.zoom).toBeLessThanOrEqual(600)
  })
})
