// cardCanvasRenderer 的 markdown 解析半邊:md 原文 → ParsedLine[](行結構 + 行內 marks)
// 繪製半邊在 cardCanvasRenderer.ts。拆開是守 CLAUDE.md §2.1 的 400 行上限

import type { Card } from '../store/cardStore'

export type LineKind = 'h1' | 'h2' | 'h3' | 'p' | 'list' | 'numbered' | 'todo' | 'quote'
export interface InlineSpan {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
}
export interface ParsedLine {
  kind: LineKind
  spans: InlineSpan[]
  indent: number
  checked?: boolean
  numberedIndex?: number
}

// 行內 marks:**bold**, `code`, *italic*, ==highlight==, [[wikilink|alias]]
const INLINE_RE =
  /(\*\*([^*\n]+?)\*\*|`([^`\n]+?)`|\*([^*\n]+?)\*|==(?:\[[gybpo]\])?([^=\n]+?)==|\[\[([a-zA-Z0-9_-]+)(?:\|([^\]]+))?\]\])/g

function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = []
  let last = 0
  let m: RegExpExecArray | null
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > last) spans.push({ text: stripMisc(text.slice(last, m.index)) })
    if (m[2] !== undefined) spans.push({ text: m[2], bold: true })
    else if (m[3] !== undefined) spans.push({ text: m[3], code: true })
    else if (m[4] !== undefined) spans.push({ text: m[4], italic: true })
    else if (m[5] !== undefined) spans.push({ text: m[5], highlight: true })
    else if (m[6] !== undefined) spans.push({ text: m[7] || m[6] }) // wikilink alias 或 id
    last = m.index + m[0].length
  }
  if (last < text.length) {
    const tail = stripMisc(text.slice(last))
    if (tail) spans.push({ text: tail })
  }
  return spans.filter((s) => s.text.length > 0)
}

// 剝其餘 token:~~strike~~ 簡化成純文字、HTML <details>/<summary> 拿掉
function stripMisc(s: string): string {
  return s
    .replace(/~~/g, '')
    .replace(/<\/?details(?:\s+open)?>/gi, '')
    .replace(/<\/?summary>/gi, '')
}

function parseLines(md: string): ParsedLine[] {
  const out: ParsedLine[] = []
  let numbered = 0
  for (const raw of md.split('\n')) {
    const indentMatch = /^( *)/.exec(raw)
    const leadingSpaces = indentMatch?.[1].length ?? 0
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    const stripped = raw.slice(leadingSpaces)

    let kind: LineKind = 'p'
    let body = stripped
    let checked: boolean | undefined
    let numberedIndex: number | undefined

    if (stripped.startsWith('### ')) {
      kind = 'h3'
      body = stripped.slice(4)
      numbered = 0
    } else if (stripped.startsWith('## ')) {
      kind = 'h2'
      body = stripped.slice(3)
      numbered = 0
    } else if (stripped.startsWith('# ')) {
      kind = 'h1'
      body = stripped.slice(2)
      numbered = 0
    } else if (stripped.startsWith('> ')) {
      kind = 'quote'
      body = stripped.slice(2)
      numbered = 0
    } else {
      const todoMatch = /^- \[( |x|X)\] (.*)$/.exec(stripped)
      const numberedMatch = /^(\d+)\. (.*)$/.exec(stripped)
      const listMatch = /^[-*+] (.*)$/.exec(stripped)
      if (todoMatch) {
        kind = 'todo'
        checked = todoMatch[1].toLowerCase() === 'x'
        body = todoMatch[2]
        numbered = 0
      } else if (numberedMatch) {
        kind = 'numbered'
        body = numberedMatch[2]
        numbered += 1
        numberedIndex = numbered
      } else if (listMatch) {
        kind = 'list'
        body = listMatch[1]
        numbered = 0
      } else {
        numbered = 0
      }
    }

    const trimmed = body.trim()
    if (!trimmed) {
      // 空行也保留 — DOM 中 markdown 段落間的空行會產生 1 個段落高的 vertical space,
      // 不保留會讓 canvas 看起來比 DOM 緊密(內容擠在一起)
      out.push({ kind: 'p', indent: 0, spans: [] })
      numbered = 0
      continue
    }
    out.push({ kind, indent, checked, numberedIndex, spans: parseInline(trimmed) })
  }
  return out
}

// WeakMap 快取 parse 結果,Card 物件變動(編輯 → 新 Card object)會自動失效
const parseCache = new WeakMap<object, ParsedLine[]>()
export function getParsedLines(card: Card): ParsedLine[] {
  const cached = parseCache.get(card)
  if (cached) return cached
  const lines = parseLines(card.md)
  parseCache.set(card, lines)
  return lines
}
