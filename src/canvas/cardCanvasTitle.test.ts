import { afterEach, describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { TITLE_GROW_MAX, TITLE_PX, layoutTitleLines, titleMetricsAt, titleMetricsToward, titleOwnPx, wayfindingTitle } from './cardCanvasTitle'

// 中文一個字 12、ASCII 6、「…」12
const measure = (t: string) => {
  let w = 0
  for (const ch of t) w += ch.charCodeAt(0) > 255 ? 12 : 6
  return w
}

function card(md: string): Card {
  return { id: 'c', md, metadata: {}, createdAt: 0, updatedAt: 0 }
}

describe('layoutTitleLines', () => {
  it('放得下就一行', () => {
    expect(layoutTitleLines(measure, '第一性原理', 100, 2)).toEqual(['第一性原理'])
  })

  it('兩行放得下就折兩行,不加省略號', () => {
    expect(layoutTitleLines(measure, '從「別人的期待」到「我的判斷」', 100, 2)).toEqual([
      '從「別人的期待」',
      '到「我的判斷」',
    ])
  })

  it('只准一行時最後退到塞得進「…」', () => {
    // 8 個字 96 + … 12 = 108 > 100,退一個字
    expect(layoutTitleLines(measure, '從「別人的期待」到「我的判斷」', 100, 1)).toEqual(['從「別人的期待…'])
  })

  it('兩行還放不下,第二行收「…」', () => {
    const lines = layoutTitleLines(measure, '一二三四五六七八九十甲乙丙丁戊己庚辛壬癸', 60, 2)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe('一二三四五')
    expect(lines[1].endsWith('…')).toBe(true)
    expect(measure(lines[1])).toBeLessThanOrEqual(60)
  })

  it('連一個字都放不下、或沒字,就不畫', () => {
    expect(layoutTitleLines(measure, '標題', 5, 2)).toEqual([])
    expect(layoutTitleLines(measure, '   ', 100, 2)).toEqual([])
    expect(layoutTitleLines(measure, '標題', 100, 0)).toEqual([])
  })

  it('第二行塞不下「字…」,「…」收到第一行尾巴,不留沒有省略號的半截標題', () => {
    // 寬 20:一行只放得下一個字,第二行連「字…」(24)都放不下
    expect(layoutTitleLines(measure, '三個字', 20, 2)).toEqual([])
    // 寬 20:第一行放「ab」(12),第二行「一…」要 24 放不下 → 第一行退成「a…」(18)
    expect(layoutTitleLines(measure, 'ab一二三', 20, 2)).toEqual(['a…'])
  })

  it('塞得下一個字但塞不下「字…」,不畫一個孤零零的「…」', () => {
    expect(layoutTitleLines(measure, '三個字', 20, 1)).toEqual([])
    expect(layoutTitleLines(measure, '三個字', 24, 1)).toEqual(['三…'])
  })
})

describe('titleMetricsToward', () => {
  afterEach(() => useUiStore.setState({ fullCardZoom: 0.5 }))

  it('換層淡入淡出的兩端:0 是找路卡片的字級,1 是完整卡片的(33 × zoom,取到 0.1px)', () => {
    // 門檻 30%、zoom 0.279(門檻往下 7%):找路卡片停在最小字級,完整卡片的標題 9.2px
    useUiStore.setState({ fullCardZoom: 0.3 })
    expect(titleMetricsToward(0.279, 200, 0).px).toBe(titleMetricsAt(0.279, 200).px)
    expect(titleMetricsAt(0.279, 200).px).toBe(TITLE_PX)
    expect(titleMetricsToward(0.279, 200, 1).px).toBe(9.2)
    expect(titleMetricsToward(0.279, 200, 0.5).px).toBe(9.6)
  })
})

describe('titleOwnPx 拉遠時放大', () => {
  afterEach(() => useUiStore.setState({ fullCardZoom: 0.5 }))

  it('門檻 50%:交界處跟完整卡片一樣大,拉遠變大,卡片窄了跟著縮,最小 TITLE_PX', () => {
    useUiStore.setState({ fullCardZoom: 0.5 })
    expect(titleOwnPx(0.5, 1000)).toBe(17) // 33 × 0.5 = 16.5
    expect(titleOwnPx(0.3, 1000)).toBe(21) // 16.5 × √(0.5 / 0.3) ≈ 21.3
    expect(titleOwnPx(0.05, 1000)).toBe(TITLE_GROW_MAX)
    expect(titleOwnPx(0.3, 60)).toBe(15) // 一行至少 4 個字:60 / 4
    expect(titleOwnPx(0.1, 30)).toBe(TITLE_PX)
  })

  it('門檻 30%:交界處約 10px,門檻設得比 30% 低時停在最小字級', () => {
    useUiStore.setState({ fullCardZoom: 0.3 })
    expect(titleOwnPx(0.3, 1000)).toBe(TITLE_PX)
    useUiStore.setState({ fullCardZoom: 0.2 })
    expect(titleOwnPx(0.19, 1000)).toBe(TITLE_PX)
  })
})

describe('wayfindingTitle', () => {
  it('筆記卡拿 H1 的純文字,marks 剝掉', () => {
    const t = wayfindingTitle(card('# **心流**發生的==條件==\n\n內文'))
    expect(t).toEqual({ text: '心流發生的條件', index: 0 })
  })

  it('沒有標題的卡拿第一個有字的行,空行跳過', () => {
    const t = wayfindingTitle(card('\n\n- 子彈一\n- 子彈二'))
    expect(t.text).toBe('子彈一')
    // 兩個空行各佔一個 p,子彈在第三行
    expect(t.index).toBe(2)
  })

  it('原文標題列不當標題,wikilink 用別名', () => {
    const md = '<details open data-topoi="source">\n<summary>原文</summary>\n[[abc123|引用的卡]]是原文\n</details>'
    const t = wayfindingTitle(card(md))
    expect(t.text).toBe('引用的卡是原文')
  })

  it('同一個 Card 物件回同一份(快取)', () => {
    const c = card('# 快取')
    expect(wayfindingTitle(c)).toBe(wayfindingTitle(c))
  })
})
