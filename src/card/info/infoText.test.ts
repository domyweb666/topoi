import { describe, expect, it } from 'vitest'
import { directionLabel, linkingLine, relativeTime, shortDate, snippetOf } from './infoText'

describe('infoText', () => {
  it('directionLabel:偏一點點不算斜角', () => {
    expect(directionLabel(300, 20)).toBe('右邊')
    expect(directionLabel(-300, -20)).toBe('左邊')
    expect(directionLabel(10, 400)).toBe('下面')
    expect(directionLabel(-10, -400)).toBe('上面')
    expect(directionLabel(200, 200)).toBe('右下')
    expect(directionLabel(-200, -150)).toBe('左上')
  })

  it('relativeTime:分鐘、小時、天,超過一個月改寫日期', () => {
    const now = new Date(2026, 11, 9, 12, 0).getTime()
    expect(relativeTime(now - 10_000, now)).toBe('剛剛')
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 分鐘前')
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe('3 小時前')
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe('3 天前')
    expect(relativeTime(new Date(2026, 6, 12).getTime(), now)).toBe('7 月 12 日')
    expect(shortDate(new Date(2025, 0, 2).getTime(), now)).toBe('2025 年 1 月 2 日')
  })

  it('linkingLine:找出寫著 [[id]] 的那一段;沒有就回空字串', () => {
    const md = '# 標題\n- 第一段\n- 拆出來的卡用連結接回去 [[abcdef123]]\n'
    expect(linkingLine(md, 'abcdef123')).toBe('拆出來的卡用連結接回去')
    expect(linkingLine(md, 'zzzzzz999')).toBe('')
  })

  it('snippetOf:跳過標題行,拿第二個有字的行', () => {
    expect(snippetOf('# 減法設計\n\n- 好產品是一直拿掉東西')).toBe('好產品是一直拿掉東西')
    expect(snippetOf('只有一行')).toBe('')
  })
})
