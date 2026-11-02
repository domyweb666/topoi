import { describe, expect, it } from 'vitest'
import { stepTitleLayout, titleLayoutFrame } from './cardCanvasTitleBlock'

// 模組狀態跨測試留著:每條先用 live 幀把排版倍率對齊到起點
function startAt(zoom: number, now: number): void {
  stepTitleLayout(zoom, now, true)
}

describe('stepTitleLayout', () => {
  it('縮放中照停手時的倍率排,停手 200ms 後才重排,重排後 150ms 淡完', () => {
    startAt(0.3, 0)
    // 一路縮小:排版倍率停在 0.3,回傳要等多久才重排
    expect(stepTitleLayout(0.28, 16, false)).toBeGreaterThan(0)
    expect(stepTitleLayout(0.26, 32, false)).toBeGreaterThan(0)
    expect(titleLayoutFrame().zoom).toBe(0.3)
    // 停手(倍率不變)還不到 200ms:照舊
    stepTitleLayout(0.26, 150, false)
    expect(titleLayoutFrame().zoom).toBe(0.3)
    // 停手 200ms:重排,開始淡入淡出,要馬上再畫
    expect(stepTitleLayout(0.26, 232, false)).toBe(0)
    expect(titleLayoutFrame()).toMatchObject({ zoom: 0.26, prevZoom: 0.3, swap: 0 })
    // 淡完就不用再畫
    expect(stepTitleLayout(0.26, 400, false)).toBe(Infinity)
    expect(titleLayoutFrame().swap).toBe(1)
  })

  it('一路縮放差到 1.6 倍,不等停手先重排一次', () => {
    startAt(0.4, 0)
    stepTitleLayout(0.3, 16, false)
    expect(titleLayoutFrame().zoom).toBe(0.4)
    stepTitleLayout(0.24, 32, false)
    expect(titleLayoutFrame().zoom).toBe(0.24)
  })

  it('不是穩定的找路層(DOM 層、換層淡入淡出中)照現在的倍率,不凍結', () => {
    startAt(0.6, 0)
    expect(stepTitleLayout(0.45, 16, true)).toBe(Infinity)
    expect(titleLayoutFrame()).toMatchObject({ zoom: 0.45, swap: 1 })
  })
})
