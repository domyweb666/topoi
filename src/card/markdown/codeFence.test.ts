import { describe, expect, it } from 'vitest'
import { parse } from './parser'
import { serialize } from './serializer'
import type { CodeBlockElement, Heading1Element } from './types'

// H9:parser 過去只認裸 ```,```js 帶語言的開欄被當段落,
// 之後「關欄」的 ``` 反而翻成開欄,fence 後整份內容被吞進 code block。

describe('code fence 帶語言(H9)', () => {
  it('```js 開欄被認出,fence 之後的內容不會被吞進 code block', () => {
    const md = '```js\nconst a = 1\n```\n# 後面的標題'
    const blocks = parse(md)
    expect(blocks).toHaveLength(2)
    const code = blocks[0] as CodeBlockElement
    expect(code.type).toBe('code-block')
    expect(code.lang).toBe('js')
    expect(code.children[0].text).toBe('const a = 1')
    const h = blocks[1] as Heading1Element
    expect(h.type).toBe('heading-1')
  })

  it('```lang round-trip 保留語言', () => {
    const md = '```python\nprint(1)\n```'
    expect(serialize(parse(md))).toBe(md)
  })

  it('裸 ``` fence round-trip 不變,節點不帶 lang', () => {
    const md = '```\nplain\n```'
    const blocks = parse(md)
    expect((blocks[0] as CodeBlockElement).lang).toBeUndefined()
    expect(serialize(blocks)).toBe(md)
  })

  it('沒關欄自動補 fence(既有行為),語言保留', () => {
    const blocks = parse('```ts\nlet x')
    expect(blocks).toHaveLength(1)
    expect((blocks[0] as CodeBlockElement).lang).toBe('ts')
    expect(serialize(blocks)).toBe('```ts\nlet x\n```')
  })

  it('行首的行內 ```code``` 不被誤當開欄(info string 不得含反引號)', () => {
    const blocks = parse('```notfence``` 後面照常')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('paragraph')
  })
})
