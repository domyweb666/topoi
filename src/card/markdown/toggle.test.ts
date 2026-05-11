import { describe, expect, it } from 'vitest'
import { parse } from './parser'
import { serialize } from './serializer'
import type { ToggleElement } from './types'

describe('toggle list markdown round-trip', () => {
  it('serialize → parse 還原 expanded toggle', () => {
    const toggle: ToggleElement = {
      type: 'toggle',
      collapsed: false,
      children: [
        { type: 'toggle-summary', children: [{ text: '我的標題' }] },
        { type: 'paragraph', children: [{ text: '段落內容' }] },
        { type: 'list-item', indent: 0, children: [{ text: '清單一' }] },
      ],
    }
    const md = serialize([toggle])
    expect(md).toContain('<details open>')
    expect(md).toContain('<summary>我的標題</summary>')
    const parsed = parse(md)
    expect(parsed).toHaveLength(1)
    const t = parsed[0] as ToggleElement
    expect(t.type).toBe('toggle')
    expect(t.collapsed).toBe(false)
    expect(t.children[0].type).toBe('toggle-summary')
    expect(t.children).toHaveLength(3)
  })

  it('collapsed=true 序列化成 <details> 不帶 open', () => {
    const toggle: ToggleElement = {
      type: 'toggle',
      collapsed: true,
      children: [
        { type: 'toggle-summary', children: [{ text: '收起來' }] },
        { type: 'paragraph', children: [{ text: 'x' }] },
      ],
    }
    const md = serialize([toggle])
    expect(md.startsWith('<details>')).toBe(true)
    expect(md.includes('<details open>')).toBe(false)
    const parsed = parse(md) as ToggleElement[]
    expect(parsed[0].collapsed).toBe(true)
  })

  it('巢狀 toggle 在 parser 端被降級成 paragraph', () => {
    const md = [
      '<details open>',
      '<summary>外</summary>',
      '',
      '<details open>',
      '<summary>內</summary>',
      '',
      'inner',
      '',
      '</details>',
      '',
      '</details>',
    ].join('\n')
    const parsed = parse(md) as ToggleElement[]
    expect(parsed).toHaveLength(1)
    const outer = parsed[0]
    expect(outer.type).toBe('toggle')
    // 內層 toggle 被降級成 paragraph(防呆訊息)
    const innerKids = outer.children.slice(1)
    for (const c of innerKids) {
      expect(c.type).not.toBe('toggle')
    }
  })

  it('toggle 跟前後其他 block 共存,順序保留', () => {
    const md = [
      '# 標題',
      '<details open>',
      '<summary>t1</summary>',
      '',
      'inner',
      '',
      '</details>',
      '> 引言',
    ].join('\n')
    const parsed = parse(md)
    expect(parsed).toHaveLength(3)
    expect(parsed[0].type).toBe('heading-1')
    expect(parsed[1].type).toBe('toggle')
    expect(parsed[2].type).toBe('block-quote')
  })

  it('空 toggle body 至少塞一個 paragraph(避免 Slate normalize 出問題)', () => {
    const md = [
      '<details open>',
      '<summary>only summary</summary>',
      '',
      '</details>',
    ].join('\n')
    const parsed = parse(md) as ToggleElement[]
    const t = parsed[0]
    expect(t.children).toHaveLength(2) // summary + 1 空 paragraph
    expect(t.children[1].type).toBe('paragraph')
  })
})
