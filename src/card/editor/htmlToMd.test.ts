// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { htmlToMd } from './htmlToMd'
import { parse } from '../markdown/parser'

describe('htmlToMd', () => {
  it('<table> 轉成 GFM table,第一列當表頭', () => {
    const html =
      '<table><thead><tr><th>欄位</th><th>內容</th></tr></thead>' +
      '<tbody><tr><td>第一欄:<strong>改善目標</strong></td><td>你真心想達成的改變</td></tr>' +
      '<tr><td>第二欄</td><td>a | b</td></tr></tbody></table>'
    const md = htmlToMd(html)
    expect(md.split('\n')).toEqual([
      '| 欄位 | 內容 |',
      '| --- | --- |',
      '| 第一欄:改善目標 | 你真心想達成的改變 |',
      '| 第二欄 | a ｜ b |',
    ])
    // 讀回來要是 table block,不是被攤平的段落
    expect(parse(md).map((b) => b.type)).toEqual(['table'])
  })

  it('沒有 thead 的表格用第一列當表頭;欄數不齊補空 cell', () => {
    const html = '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>'
    expect(htmlToMd(html).split('\n')).toEqual(['| a | b |', '| --- | --- |', '| c |  |'])
  })

  it('有序清單 → 1. 開頭,序號讀回時重算', () => {
    const md = htmlToMd('<ol><li>甲</li><li>乙</li></ol>')
    expect(md).toBe('1. 甲\n1. 乙')
    expect(parse(md).map((b) => b.type)).toEqual(['numbered-list-item', 'numbered-list-item'])
  })
})
