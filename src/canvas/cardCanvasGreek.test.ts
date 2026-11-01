import { describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { getParsedLines } from './cardMarkdownParse'
import { layoutCard, measureLines } from './cardCanvasRenderer'
import { HIGHLIGHT_BG } from '../card/markdown/highlightColors'
import { buildGreekModel, greekModelFor } from './cardCanvasGreek'

// happy-dom 沒有 canvas 量測:假的 ctx 照字級算寬(中文一個字 = 字級、ASCII 半個),
// 斷行與灰線的位置只要自洽就能驗
function fakeCtx(): CanvasRenderingContext2D {
  const ctx = {
    font: '400 14px x',
    measureText(text: string) {
      const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '14')
      let w = 0
      for (const ch of text) w += ch.charCodeAt(0) > 255 ? px : px / 2
      return { width: w }
    },
  }
  return ctx as unknown as CanvasRenderingContext2D
}

function card(md: string): Card {
  return { id: 'c1', md, metadata: {}, createdAt: 0, updatedAt: 0 }
}

const MD = '# 標題\n\n一段很長的內文==重點==\n\n- 子彈\n'

describe('buildGreekModel', () => {
  it('標題、內文、清單各出一組矩形,螢光筆進色帶', () => {
    const ctx = fakeCtx()
    const c = card(MD)
    const lines = getParsedLines(c)
    const wraps = layoutCard(ctx, c, 436)
    const model = buildGreekModel(ctx, lines, wraps, 0, lines.length, 480)
    // h1 一個 span 一條深線
    expect(model.heads).toHaveLength(1)
    // 內文兩個 span(純文字 + 螢光)+ 清單一個 span
    expect(model.bars).toHaveLength(3)
    // 清單圓點一個記號
    expect(model.marks).toHaveLength(1)
    const green = model.highlights.get(HIGHLIGHT_BG.green)
    expect(green).toHaveLength(1)
    // 螢光帶跟它那段灰線同 x、同寬
    expect(green?.[0].x).toBe(model.bars[1].x)
    expect(green?.[0].w).toBe(model.bars[1].w)
    // 由上往下
    expect(model.heads[0].y).toBeLessThan(model.bars[0].y)
    expect(model.bars[0].y).toBeLessThan(model.bars[2].y)
  })

  it('自然高度跟幾何版的 measureLines 一樣(同一套 margin 合併)', () => {
    const ctx = fakeCtx()
    const c = card(MD)
    const lines = getParsedLines(c)
    const wraps = layoutCard(ctx, c, 436)
    const model = buildGreekModel(ctx, lines, wraps, 0, lines.length, 480)
    expect(model.height).toBeCloseTo(measureLines(lines, wraps, 0, lines.length), 5)
    const compact = buildGreekModel(ctx, lines, wraps, 1, lines.length, 480, { compactEmpty: true })
    expect(compact.height).toBeCloseTo(measureLines(lines, wraps, 1, lines.length, { compactEmpty: true }), 5)
  })

  it('折行的段落每個視覺行一條線', () => {
    const ctx = fakeCtx()
    const c = card('三十個字'.repeat(10))
    const lines = getParsedLines(c)
    // 內文 17px 字(2026-11-02),寬 170 → 一行 10 個中文字,40 個字折成 4 行
    const wraps = layoutCard(ctx, c, 170)
    const model = buildGreekModel(ctx, lines, wraps, 0, lines.length, 214)
    expect(model.bars).toHaveLength(4)
    expect(new Set(model.bars.map((b) => b.y)).size).toBe(4)
  })

  it('同卡同寬同區段回同一份模型,寬度變了才重建', () => {
    const ctx = fakeCtx()
    const c = card(MD)
    const lines = getParsedLines(c)
    const wraps = layoutCard(ctx, c, 436)
    const a = greekModelFor(ctx, c, lines, wraps, 0, lines.length, 480)
    const b = greekModelFor(ctx, c, lines, wraps, 0, lines.length, 480)
    expect(b).toBe(a)
    const wraps2 = layoutCard(ctx, c, 236)
    const d = greekModelFor(ctx, c, lines, wraps2, 0, lines.length, 280)
    expect(d).not.toBe(a)
  })
})
