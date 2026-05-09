import { Element as SlateElement, Node } from 'slate'
import type { BaseEditor, BaseRange, Descendant } from 'slate'
import type { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'

// 卡片內 markdown ↔ Slate 的轉換
// 階段 5:結構化 inline marks(bold/italic/code 在 Slate 中是 mark 不是文字)
// → 編輯時看不到 ** / * / ` 標記符,跟預覽渲染 0 誤差

export type CustomText = {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
}

export type ParagraphElement = { type: 'paragraph'; children: CustomText[] }
export type Heading1Element = { type: 'heading-1'; children: CustomText[] }
export type Heading2Element = { type: 'heading-2'; children: CustomText[] }
export type Heading3Element = { type: 'heading-3'; children: CustomText[] }
export type ListItemElement = {
  type: 'list-item'
  indent?: number
  children: CustomText[]
}
export type BlockQuoteElement = { type: 'block-quote'; children: CustomText[] }
export type CodeBlockElement = { type: 'code-block'; children: CustomText[] }

export type CardboxElement =
  | ParagraphElement
  | Heading1Element
  | Heading2Element
  | Heading3Element
  | ListItemElement
  | BlockQuoteElement
  | CodeBlockElement

export type CardboxRange = BaseRange & {
  bold?: boolean
  italic?: boolean
  code?: boolean
}

declare module 'slate' {
  interface CustomTypes {
    Editor: BaseEditor & ReactEditor & HistoryEditor
    Element: CardboxElement
    Text: CustomText
    Range: CardboxRange
  }
}

export type CardboxBlockType = CardboxElement['type']

// ── 行內 markdown 解析 ─────────────────────────────────────
// 順序:**bold** → *italic* → `code`
// 不處理 nested(*** 或 *_等)和跨行,for 階段 5 minimal 夠用
const INLINE_RE = /(\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*|`([^`\n]+?)`)/g

function parseInlineText(text: string): CustomText[] {
  const tokens: CustomText[] = []
  let lastEnd = 0
  let m: RegExpExecArray | null
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > lastEnd) tokens.push({ text: text.slice(lastEnd, m.index) })
    if (m[2] !== undefined) tokens.push({ text: m[2], bold: true })
    else if (m[3] !== undefined) tokens.push({ text: m[3], italic: true })
    else if (m[4] !== undefined) tokens.push({ text: m[4], code: true })
    lastEnd = m.index + m[0].length
  }
  if (lastEnd < text.length) tokens.push({ text: text.slice(lastEnd) })
  if (tokens.length === 0) tokens.push({ text: '' })
  return tokens
}

function serializeInlineText(children: CustomText[]): string {
  return children
    .map((c) => {
      let t = c.text
      // 內到外:code → italic → bold
      if (c.code) t = '`' + t + '`'
      if (c.italic) t = '*' + t + '*'
      if (c.bold) t = '**' + t + '**'
      return t
    })
    .join('')
}

// ── parse(md → Slate) ─────────────────────────────────────

function parseLine(line: string): CardboxElement {
  // 偵測 list 縮排(每 2 空白 = 1 indent 級)
  const indentMatch = /^( *)/.exec(line)
  const leadingSpaces = indentMatch?.[1].length ?? 0
  const stripped = line.slice(leadingSpaces)

  if (stripped.startsWith('### '))
    return { type: 'heading-3', children: parseInlineText(stripped.slice(4)) }
  if (stripped.startsWith('## '))
    return { type: 'heading-2', children: parseInlineText(stripped.slice(3)) }
  if (stripped.startsWith('# '))
    return { type: 'heading-1', children: parseInlineText(stripped.slice(2)) }
  if (stripped.startsWith('> '))
    return { type: 'block-quote', children: parseInlineText(stripped.slice(2)) }
  if (stripped.startsWith('- ') || stripped.startsWith('* ')) {
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    return {
      type: 'list-item',
      indent,
      children: parseInlineText(stripped.slice(2)),
    }
  }
  return { type: 'paragraph', children: parseInlineText(line) }
}

function parse(md: string): CardboxElement[] {
  const lines = md.length === 0 ? [''] : md.split('\n')
  const result: CardboxElement[] = []
  let inCode = false
  let codeBuffer: string[] = []
  for (const line of lines) {
    if (inCode) {
      if (line.trim() === '```') {
        result.push({ type: 'code-block', children: [{ text: codeBuffer.join('\n') }] })
        inCode = false
        codeBuffer = []
      } else {
        codeBuffer.push(line)
      }
    } else if (line.trim() === '```') {
      inCode = true
    } else {
      result.push(parseLine(line))
    }
  }
  if (inCode) {
    result.push({ type: 'code-block', children: [{ text: codeBuffer.join('\n') }] })
  }
  return result
}

// ── serialize(Slate → md) ─────────────────────────────────

function serializeBlock(node: CardboxElement): string {
  switch (node.type) {
    case 'heading-1':
      return `# ${serializeInlineText(node.children)}`
    case 'heading-2':
      return `## ${serializeInlineText(node.children)}`
    case 'heading-3':
      return `### ${serializeInlineText(node.children)}`
    case 'list-item': {
      const indent = node.indent ?? 0
      return `${'  '.repeat(indent)}- ${serializeInlineText(node.children)}`
    }
    case 'block-quote':
      return `> ${serializeInlineText(node.children)}`
    case 'code-block':
      // code-block 不處理 inline marks(原樣 round-trip)
      return `\`\`\`\n${node.children.map((c) => c.text).join('')}\n\`\`\``
    default:
      return serializeInlineText(node.children)
  }
}

function serialize(nodes: Descendant[]): string {
  return nodes
    .map((n) => {
      if (SlateElement.isElement(n)) return serializeBlock(n as CardboxElement)
      return Node.string(n)
    })
    .join('\n')
}

// ── LRU 快取 ───────────────────────────────────────────────

class LRU<K, V> {
  private map = new Map<K, V>()
  private cap: number
  constructor(cap: number) {
    this.cap = cap
  }
  get(k: K): V | undefined {
    const v = this.map.get(k)
    if (v === undefined) return undefined
    this.map.delete(k)
    this.map.set(k, v)
    return v
  }
  set(k: K, v: V): void {
    if (this.map.has(k)) {
      this.map.delete(k)
    } else if (this.map.size >= this.cap) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
    }
    this.map.set(k, v)
  }
}

const cache = new LRU<string, CardboxElement[]>(50)

export function mdToSlate(md: string): Descendant[] {
  const cached = cache.get(md)
  if (cached) return cached
  const nodes = parse(md)
  cache.set(md, nodes)
  return nodes
}

export function slateToMd(nodes: Descendant[]): string {
  return serialize(nodes)
}
