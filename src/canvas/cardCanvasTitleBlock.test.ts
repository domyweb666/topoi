import { afterEach, describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { PADDING_LEFT } from './cardCanvasStyles'
import { TITLE_PX } from './cardCanvasTitle'
import { layoutTitleBlock, type TitleBlock } from './cardCanvasTitleBlock'

// happy-dom 沒有 canvas 量測:假的 ctx 照字級算寬(中文一個字 = 字級)
function fakeCtx(): CanvasRenderingContext2D {
  const ctx = {
    font: '700 10px x',
    measureText(text: string) {
      const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '10')
      let w = 0
      for (const ch of text) w += ch.charCodeAt(0) > 255 ? px : px / 2
      return { width: w }
    },
  }
  return ctx as unknown as CanvasRenderingContext2D
}

const TITLE = '為什麼觀察身體能得到解脫這件事情要從呼吸開始講起'
const card: Card = { id: 'c1', md: `# ${TITLE}`, metadata: {}, createdAt: 0, updatedAt: 0 }

// 480 × 300 的卡片放在原點,畫在倍率 zoom
function at(zoom: number, reserveLayout = 0, reserveNow = 0): TitleBlock | null {
  return layoutTitleBlock(fakeCtx(), card, TITLE, zoom, 0, 0, 480 * zoom, 300 * zoom, PADDING_LEFT, 40, reserveLayout, reserveNow, null)
}

describe('layoutTitleBlock', () => {
  afterEach(() => useUiStore.setState({ fullCardZoom: 0.5 }))

  it('封底以上:照門檻處排好的斷行與字級(取整數),整塊等比縮放', () => {
    useUiStore.setState({ fullCardZoom: 0.5 })
    const a = at(0.48)
    const b = at(0.33)
    if (a?.kind !== 'scaled' || b?.kind !== 'scaled') throw new Error('應該是等比縮放')
    expect(b.lines).toEqual(a.lines)
    expect(a.lines.length).toBe(2)
    expect(a.tm.px).toBe(17)
    expect(a.tm.px * a.scale).toBeCloseTo(17 * (0.48 / 0.5))
    expect(b.tm.px * b.scale).toBeCloseTo(17 * (0.33 / 0.5))
  })

  it('封底往上那一段第二行跟著倍率淡掉,標題區的底跟著收;封底處字級剛好 TITLE_PX', () => {
    // 門檻 50%:17px 等比縮到 10px 在 0.5 × 10 / 17
    const FLOOR = (0.5 * TITLE_PX) / 17
    const top = at(FLOOR * 1.3)
    const mid = at(FLOOR * 1.125)
    const low = at(FLOOR)
    if (top?.kind !== 'scaled' || mid?.kind !== 'scaled' || low?.kind !== 'scaled') throw new Error('應該是等比縮放')
    expect(top.tailAlpha).toBe(1)
    expect(mid.tailAlpha).toBeCloseTo(0.5)
    expect(low.tailAlpha).toBe(0)
    expect(low.tm.px * low.scale).toBeCloseTo(TITLE_PX)
    expect(low.bottom).toBeCloseTo((top.bottom * low.scale) / top.scale - low.tm.lineH * low.scale)
  })

  it('封底以下:固定 TITLE_PX 一行,卡片變窄只少尾巴的字,開頭不變', () => {
    const a = at(0.25)
    const b = at(0.12)
    if (a?.kind !== 'clip' || b?.kind !== 'clip') throw new Error('應該是一行模式')
    expect(a.tm.px).toBe(TITLE_PX)
    expect(TITLE.startsWith(a.text)).toBe(true)
    expect(a.text.startsWith(b.text)).toBe(true)
    expect(b.text.length).toBeLessThan(a.text.length)
    // 放不下:右緣淡出
    expect(b.fadeFrom).toBeLessThan(b.right)
  })

  it('角標:斷行照「有角標」留,這一幀有沒有畫角標不影響斷行', () => {
    const a = at(0.45, 60, 60)
    const b = at(0.45, 60, 0)
    if (a?.kind !== 'scaled' || b?.kind !== 'scaled') throw new Error('應該是等比縮放')
    expect(b.lines).toEqual(a.lines)
    const none = at(0.45)
    if (none?.kind !== 'scaled') throw new Error('應該是等比縮放')
    expect(a.lines[0].length).toBeLessThan(none.lines[0].length)
  })
})
