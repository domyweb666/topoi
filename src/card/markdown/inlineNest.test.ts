import { describe, expect, it } from 'vitest'
import { parse } from './parser'
import { serialize } from './serializer'
import type { CustomText, ParagraphElement } from './types'

// 巢狀行內 marks 的 round-trip。
// 這組測試鎖的是 2026-08-26 修掉的 bug:序列化把 marks 層層包起來
// (`**==字==**`),但解析是平的一層,只認最外層 → 螢光掉光、`==` 變成字面文字。
function textsOf(md: string): CustomText[] {
  const p = parse(md)[0] as ParagraphElement
  return p.children.filter((c): c is CustomText => !('type' in c))
}

// 從一組 marks 造一個單一 leaf 的段落,序列化再解析回來
function roundTrip(leaf: CustomText): CustomText {
  const md = serialize([{ type: 'paragraph', children: [leaf] }])
  const out = textsOf(md).filter((t) => t.text.length > 0)
  expect(out).toHaveLength(1)
  return out[0]
}

describe('巢狀 inline marks', () => {
  it('粗體 + 螢光 round-trip 不掉螢光、不吐出 == 字面', () => {
    const md = serialize([
      { type: 'paragraph', children: [{ text: '重點', bold: true, highlight: true, highlightColor: 'green' }] },
    ])
    expect(md).toBe('**==重點==**')
    const t = roundTrip({ text: '重點', bold: true, highlight: true, highlightColor: 'green' })
    expect(t.text).toBe('重點')
    expect(t.bold).toBe(true)
    expect(t.highlight).toBe(true)
  })

  it('粗體 + 非預設色螢光保留色碼', () => {
    const t = roundTrip({ text: '渴望', bold: true, highlight: true, highlightColor: 'yellow' })
    expect(t.text).toBe('渴望')
    expect(t.bold).toBe(true)
    expect(t.highlightColor).toBe('yellow')
  })

  it('粗體 + 斜體(***x***)不會漏出星號', () => {
    const t = roundTrip({ text: 'x', bold: true, italic: true })
    expect(t).toMatchObject({ text: 'x', bold: true, italic: true })
  })

  it('三層:粗體 + 螢光 + 斜體', () => {
    const t = roundTrip({ text: '字', bold: true, italic: true, highlight: true, highlightColor: 'blue' })
    expect(t).toMatchObject({ text: '字', bold: true, italic: true, highlight: true, highlightColor: 'blue' })
  })

  it('粗體 + 刪除線 / 螢光 + 刪除線 / 粗體 + code', () => {
    expect(roundTrip({ text: 'a', bold: true, strikethrough: true })).toMatchObject({ bold: true, strikethrough: true })
    expect(roundTrip({ text: 'b', highlight: true, strikethrough: true })).toMatchObject({ highlight: true, strikethrough: true })
    expect(roundTrip({ text: 'c', bold: true, code: true })).toMatchObject({ bold: true, code: true })
  })

  it('code 內文不再往下解析(裡面的 ** 是程式碼)', () => {
    const t = textsOf('`a ** b`').filter((x) => x.text.length > 0)
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ text: 'a ** b', code: true })
  })

  it('相鄰不同 marks 的 run 各自成立', () => {
    const md = serialize([
      {
        type: 'paragraph',
        children: [
          { text: '前 ', bold: true },
          { text: '中', bold: true, italic: true },
          { text: ' 後', bold: true },
        ],
      },
    ])
    const out = textsOf(md).filter((t) => t.text.length > 0)
    expect(out.map((t) => t.text).join('')).toBe('前 中 後')
    expect(out.every((t) => t.bold)).toBe(true)
    expect(out.find((t) => t.text === '中')?.italic).toBe(true)
  })

  it('沒有 marks 的純文字維持原本形狀(不多帶欄位)', () => {
    expect(textsOf('純文字')).toEqual([{ text: '純文字' }])
  })

  it('落單的標記符不吃字', () => {
    expect(textsOf('2 ** 3 是什麼')[0].text).toBe('2 ** 3 是什麼')
    expect(textsOf('a * b')[0].text).toBe('a * b')
  })
})
