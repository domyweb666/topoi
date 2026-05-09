import type { CardboxElement, CustomText } from './types'

// 行內 markdown 解析
// 順序:**bold** → *italic* → `code`
// 不處理 nested(*** 或 *_ 等)和跨行
const INLINE_RE = /(\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*|`([^`\n]+?)`)/g

export function parseInlineText(text: string): CustomText[] {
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

export function parse(md: string): CardboxElement[] {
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
