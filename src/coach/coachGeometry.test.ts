import { describe, expect, it } from 'vitest'
import { CARD_GAP, EDGE_MARGIN, holeBox, outsideViewport, placeCard, scrimPath } from './coachGeometry'

const VW = 1280
const VH = 800
const CARD_W = 320
const CARD_H = 140

describe('placeCard', () => {
  it('下方放得下就放下方,水平對齊洞的中心', () => {
    const hole = { x: 600, y: 100, w: 40, h: 40 }
    expect(placeCard(hole, CARD_W, CARD_H, VW, VH)).toEqual({ x: 620 - CARD_W / 2, y: 140 + CARD_GAP })
  })

  it('目標在視窗底部(下方工具塢)時改放上方', () => {
    const hole = { x: 600, y: 740, w: 80, h: 40 }
    const pos = placeCard(hole, CARD_W, CARD_H, VW, VH)
    expect(pos.y).toBe(740 - CARD_GAP - CARD_H)
  })

  it('目標貼著視窗邊時,說明卡夾在視窗內', () => {
    const hole = { x: 1250, y: 100, w: 24, h: 24 }
    const pos = placeCard(hole, CARD_W, CARD_H, VW, VH)
    expect(pos.x).toBe(VW - CARD_W - EDGE_MARGIN)
  })

  it('上下都放不下時放到旁邊,不蓋住洞', () => {
    const hole = { x: 100, y: 20, w: 60, h: 760 }
    const pos = placeCard(hole, CARD_W, CARD_H, VW, VH)
    expect(pos.x).toBe(160 + CARD_GAP)
  })

  it('四邊都放不下(視窗很小)還是整張留在視窗內', () => {
    const hole = { x: 10, y: 10, w: 340, h: 280 }
    const pos = placeCard(hole, CARD_W, CARD_H, 360, 300)
    expect(pos.x).toBeGreaterThanOrEqual(EDGE_MARGIN)
    expect(pos.y + CARD_H).toBeLessThanOrEqual(300 - EDGE_MARGIN)
  })
})

describe('holeBox / scrimPath / outsideViewport', () => {
  it('洞比目標四邊各外擴 padding', () => {
    expect(holeBox({ x: 100, y: 50, w: 26, h: 26 }, 6)).toEqual({ x: 94, y: 44, w: 38, h: 38 })
  })

  it('路徑是視窗外框加一個洞,圓角不超過洞的一半', () => {
    const d = scrimPath(800, 600, { x: 10, y: 10, w: 20, h: 20 }, 999)
    expect(d.startsWith('M0 0H800V600H0Z')).toBe(true)
    expect(d).toContain('A10 10 0 0 1')
  })

  it('目標完全在視窗外、或沒有大小,算不見了', () => {
    expect(outsideViewport({ x: -50, y: 10, w: 40, h: 40 }, VW, VH)).toBe(true)
    expect(outsideViewport({ x: 10, y: VH, w: 40, h: 40 }, VW, VH)).toBe(true)
    expect(outsideViewport({ x: 10, y: 10, w: 0, h: 0 }, VW, VH)).toBe(true)
    expect(outsideViewport({ x: -10, y: 10, w: 40, h: 40 }, VW, VH)).toBe(false)
  })
})
