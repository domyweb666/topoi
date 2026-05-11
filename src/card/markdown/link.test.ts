import { describe, expect, it } from 'vitest'
import { parse } from './parser'
import { serialize } from './serializer'
import type { LinkElement, ParagraphElement } from './types'

describe('link inline markdown round-trip', () => {
  it('parse [text](url) → LinkElement', () => {
    const blocks = parse('看看 [我的網站](https://example.com) 吧')
    expect(blocks).toHaveLength(1)
    const p = blocks[0] as ParagraphElement
    expect(p.type).toBe('paragraph')
    // 預期 children:[text, link, text]
    expect(p.children.length).toBeGreaterThanOrEqual(3)
    const link = p.children.find(
      (c) => 'type' in c && c.type === 'link',
    ) as LinkElement
    expect(link).toBeDefined()
    expect(link.url).toBe('https://example.com')
    expect(link.children[0].text).toBe('我的網站')
  })

  it('parse <url> autolink → text === url', () => {
    const blocks = parse('see <https://foo.bar/baz>')
    const p = blocks[0] as ParagraphElement
    const link = p.children.find(
      (c) => 'type' in c && c.type === 'link',
    ) as LinkElement
    expect(link.url).toBe('https://foo.bar/baz')
    expect(link.children[0].text).toBe('https://foo.bar/baz')
  })

  it('serialize → 短路成 autolink 當 text === url', () => {
    const md = serialize([
      {
        type: 'paragraph',
        children: [
          { text: '' },
          {
            type: 'link',
            url: 'https://example.com',
            children: [{ text: 'https://example.com' }],
          },
          { text: '' },
        ],
      },
    ])
    expect(md).toContain('<https://example.com>')
  })

  it('serialize → [text](url) 當 text !== url', () => {
    const md = serialize([
      {
        type: 'paragraph',
        children: [
          { text: '前 ' },
          {
            type: 'link',
            url: 'https://example.com',
            children: [{ text: '我的站' }],
          },
          { text: ' 後' },
        ],
      },
    ])
    expect(md).toBe('前 [我的站](https://example.com) 後')
  })

  it('round-trip 保持 url 不變', () => {
    const original = '看 [點我](https://example.com/path?q=1) 嗨'
    const parsed = parse(original)
    const back = serialize(parsed)
    expect(back).toBe(original)
  })

  it('wikilink 優先於 link(雙 [[ 不會被當 link 吞)', () => {
    const blocks = parse('引用 [[abc-123]] 卡片')
    const p = blocks[0] as ParagraphElement
    const cardRef = p.children.find(
      (c) => 'type' in c && c.type === 'card-ref',
    )
    expect(cardRef).toBeDefined()
    // 不應該被解析成 link
    const link = p.children.find(
      (c) => 'type' in c && c.type === 'link',
    )
    expect(link).toBeUndefined()
  })
})
