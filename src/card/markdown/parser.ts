import type { CardRefElement, CardboxElement, CustomText } from './types'

type InlineChild = CustomText | CardRefElement

// 行內 markdown 解析
// 順序:**bold** → ==highlight== → ~~strike~~ → *italic* → `code` → [[wikilink]]
// 不處理 nested(*** 或 *_ 等)和跨行
const INLINE_RE =
  /(\*\*([^*\n]+?)\*\*|==([^=\n]+?)==|~~([^~\n]+?)~~|\*([^*\n]+?)\*|`([^`\n]+?)`|\[\[([a-zA-Z0-9_-]{6,})\]\])/g

export function parseInlineText(text: string): InlineChild[] {
  const tokens: InlineChild[] = []
  let lastEnd = 0
  let m: RegExpExecArray | null
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > lastEnd) tokens.push({ text: text.slice(lastEnd, m.index) })
    if (m[2] !== undefined) tokens.push({ text: m[2], bold: true })
    else if (m[3] !== undefined) tokens.push({ text: m[3], highlight: true })
    else if (m[4] !== undefined) tokens.push({ text: m[4], strikethrough: true })
    else if (m[5] !== undefined) tokens.push({ text: m[5], italic: true })
    else if (m[6] !== undefined) tokens.push({ text: m[6], code: true })
    else if (m[7] !== undefined) {
      // wikilink:inline void Slate node(text 必須有空字串 children)
      tokens.push({
        type: 'card-ref',
        targetId: m[7],
        children: [{ text: '' }],
      })
    }
    lastEnd = m.index + m[0].length
  }
  if (lastEnd < text.length) tokens.push({ text: text.slice(lastEnd) })
  // Slate 規則:inline void 前後必須各有一個 text node(不然 selection 會壞)
  // 若整段就一個 card-ref,前後補空 text;若 token 流不是「text-開頭/結尾」也補
  if (tokens.length === 0) tokens.push({ text: '' })
  if ('type' in tokens[0]) tokens.unshift({ text: '' })
  if ('type' in tokens[tokens.length - 1]) tokens.push({ text: '' })
  // 兩個 card-ref 相鄰之間補一個空 text
  for (let i = 1; i < tokens.length; i++) {
    if ('type' in tokens[i] && 'type' in tokens[i - 1]) {
      tokens.splice(i, 0, { text: '' })
      i++
    }
  }
  return tokens
}

export function parseLine(line: string): CardboxElement {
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
  // todo-item 必須在 list-item 之前測,因為 `- [ ] ` 也會 match `- `
  const todo = /^- \[( |x|X)\] (.*)$/.exec(stripped)
  if (todo) {
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    return {
      type: 'todo-item',
      checked: todo[1].toLowerCase() === 'x',
      indent,
      children: parseInlineText(todo[2]),
    }
  }
  if (stripped.startsWith('- ') || stripped.startsWith('* ')) {
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    return {
      type: 'list-item',
      indent,
      children: parseInlineText(stripped.slice(2)),
    }
  }
  // numbered list: `\d+. ` 開頭(序號值不存,渲染時重算)
  const numbered = /^(\d+)\. (.*)$/.exec(stripped)
  if (numbered) {
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    return {
      type: 'numbered-list-item',
      indent,
      children: parseInlineText(numbered[2]),
    }
  }
  return { type: 'paragraph', children: parseInlineText(line) }
}

// GFM table 對齊行:|---|---|... 或 | :---: | :---|
const TABLE_ALIGN_RE = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/

function isTableHeaderLine(line: string): boolean {
  return /^\|.*\|$/.test(line.trim()) || /^\|/.test(line.trim())
}

export function parse(md: string): CardboxElement[] {
  const lines = md.length === 0 ? [''] : md.split('\n')
  const result: CardboxElement[] = []
  let inCode = false
  let codeBuffer: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (inCode) {
      if (line.trim() === '```') {
        result.push({ type: 'code-block', children: [{ text: codeBuffer.join('\n') }] })
        inCode = false
        codeBuffer = []
      } else {
        codeBuffer.push(line)
      }
      continue
    }
    if (line.trim() === '```') {
      inCode = true
      continue
    }
    // GFM table:第 i 行以 `|` 開頭 + 第 i+1 行是對齊行 → 收集連續 | 行
    if (
      isTableHeaderLine(line) &&
      i + 1 < lines.length &&
      TABLE_ALIGN_RE.test(lines[i + 1])
    ) {
      const buf: string[] = [line, lines[i + 1]]
      let j = i + 2
      while (j < lines.length && isTableHeaderLine(lines[j])) {
        buf.push(lines[j])
        j++
      }
      result.push({ type: 'table', raw: buf.join('\n'), children: [{ text: '' }] })
      i = j - 1
      continue
    }
    result.push(parseLine(line))
  }
  if (inCode) {
    result.push({ type: 'code-block', children: [{ text: codeBuffer.join('\n') }] })
  }
  return result
}
