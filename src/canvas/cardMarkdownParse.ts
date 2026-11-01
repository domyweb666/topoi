// cardCanvasRenderer 的 markdown 解析半邊:md 原文 → ParsedLine[](行結構 + 行內 marks)
// 繪製半邊在 cardCanvasRenderer.ts。拆開是守 CLAUDE.md §2.1 的 400 行上限

import type { Card } from '../store/cardStore'
import { detailsIsSource } from '../card/markdown/parser'
import { HIGHLIGHT_FROM_CODE } from '../card/markdown/highlightColors'
import type { HighlightColor } from '../card/markdown/types'

// sourceHead:原文區(筆記卡第三格)的標題列。不是文字行,cardCanvasNote 自己畫成一條帶子;
// 它後面的行就是原文內容(收合時沒有後面的行)
// question:問題集的一條頂層問題(`- [?] `,2026-11-02)。numberedIndex 是編號,
// checked 是「答過了沒」(行內有沒有指向卡片的 wikilink,跟 card/questionSet.ts 同一個判準),
// refs 是答案卡的 id(畫在問題底下的小標籤)。subQuestion:縮排的子問題,只是一條細左線的補充
export type LineKind =
  | 'h1' | 'h2' | 'h3' | 'p' | 'list' | 'numbered' | 'todo' | 'quote' | 'divider' | 'sourceHead'
  | 'question' | 'subQuestion'
export interface InlineSpan {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
  // 螢光色碼(g/y/b/p/o),沒寫就是預設綠;跟近景 DOM 查同一張 HIGHLIGHT_BG 表
  highlightColor?: HighlightColor
}
export interface ParsedLine {
  kind: LineKind
  spans: InlineSpan[]
  indent: number
  checked?: boolean
  numberedIndex?: number
  // 只給 sourceHead:原文區收著(DOM 是「▶ 原文」一條小面板,內容看不見)
  collapsed?: boolean
  // 只給 question:答案卡的 id
  refs?: string[]
}

// 行內 marks:***both***, **bold**, `code`, *italic*, ==highlight==, [[wikilink|alias]]
// 跟 card/markdown/parser.ts 同一套規則(遞迴 + *** 特判),兩邊要一起改,
// 不然近景 DOM 跟遠景 canvas 會長得不一樣
const MAX_MARK_DEPTH = 6

// 帶 g 旗標的 RegExp 有 lastIndex 狀態,遞迴不能共用同一個實例
function inlineRe(): RegExp {
  return /(\*\*\*([^\n]+?)\*\*\*|\*\*([^\n]+?)\*\*|`([^`\n]+?)`|\*([^*\n]+?)\*|==(?:\[([gybpo])\])?([^=\n]+?)==|\[\[([a-zA-Z0-9_-]+)(?:\|([^\]]+))?\]\])/g
}

type SpanMarks = Omit<InlineSpan, 'text'>

function parseInlineInto(out: InlineSpan[], text: string, marks: SpanMarks, depth: number): void {
  if (text.length === 0) return
  if (depth >= MAX_MARK_DEPTH) {
    out.push({ ...marks, text })
    return
  }
  const re = inlineRe()
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ ...marks, text: stripMisc(text.slice(last, m.index)) })
    if (m[2] !== undefined) parseInlineInto(out, m[2], { ...marks, bold: true, italic: true }, depth + 1)
    else if (m[3] !== undefined) parseInlineInto(out, m[3], { ...marks, bold: true }, depth + 1)
    else if (m[4] !== undefined) out.push({ ...marks, text: m[4], code: true })
    else if (m[5] !== undefined) parseInlineInto(out, m[5], { ...marks, italic: true }, depth + 1)
    else if (m[7] !== undefined) {
      // 色碼群組 m[6] 可選;沒寫 = 預設綠(跟 card/markdown/parser.ts 同一條規則)
      const highlightColor = m[6] !== undefined ? HIGHLIGHT_FROM_CODE[m[6]] : undefined
      parseInlineInto(out, m[7], { ...marks, highlight: true, highlightColor }, depth + 1)
    } else if (m[8] !== undefined) out.push({ ...marks, text: m[9] || m[8] }) // wikilink alias 或 id
    last = m.index + m[0].length
  }
  if (last < text.length) {
    const tail = stripMisc(text.slice(last))
    if (tail) out.push({ ...marks, text: tail })
  }
}

function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = []
  parseInlineInto(spans, text, {}, 0)
  return spans.filter((s) => s.text.length > 0)
}

// 剝其餘 token:~~strike~~ 簡化成純文字、HTML <details>/<summary> 拿掉
function stripMisc(s: string): string {
  return s
    .replace(/~~/g, '')
    .replace(/<\/?details(?:\s+open)?>/gi, '')
    .replace(/<\/?summary>/gi, '')
}

// 屬性一律吃進來:原文區是 `<details open data-topoi="source">`
const DETAILS_OPEN_RE = /^\s*<details\b([^>]*)>\s*$/i
const DETAILS_CLOSE_RE = /^\s*<\/details>\s*$/i
const SUMMARY_LINE_RE = /^\s*<summary>(.*)<\/summary>\s*$/i
// 分隔線:整行只有三個以上的 -
const DIVIDER_RE = /^-{3,}$/
// 問題行與「答過」的判準,跟 card/markdown/parser.ts、card/questionSet.ts 同一套
const QUESTION_RE = /^- \[\?\] ?(.*)$/
const QUESTION_ANSWER_G_RE = /\[\[([a-zA-Z0-9_-]{6,})(?:\|[^\]]*)?\]\]/g

function parseLines(md: string): ParsedLine[] {
  const out: ParsedLine[] = []
  let numbered = 0
  let questionNo = 0 // 頂層問題的編號,同 DOM 的 CSS counter(qnum):整張卡數下去,不被別的區塊打斷
  // 收合中的 toggle:body 在近景 DOM 是看不見的,遠景也要跟著藏,
  // 不然「原文收起來、卡片只剩子彈」的卡在遠景會整片都是原文
  let skipDepth = 0
  // 原文區的 summary(「原文」)不當內文畫:標題列由 cardCanvasNote 畫成帶子(2026-11-01 3b)
  let swallowSummary = false
  // details 內文前後的空行不算(同 card/markdown/parser.ts 的 trim):存檔格式是 summary 後面空一行,
  // 以前遠景把它當成一個壓扁的空段落,原文內文整段比 DOM 低 13.6px(2026-11-02)
  let skipLeadingBlank = false
  let bodyStart = -1
  const rawLines = md.split('\n')
  for (let li = 0; li < rawLines.length; li++) {
    const raw = rawLines[li]
    if (skipDepth > 0) {
      if (DETAILS_OPEN_RE.test(raw)) skipDepth++
      else if (DETAILS_CLOSE_RE.test(raw)) skipDepth--
      continue
    }
    const detailsOpen = DETAILS_OPEN_RE.exec(raw)
    if (detailsOpen) {
      const isOpen = /\bopen\b/i.test(detailsOpen[1] ?? '')
      // 往下找 summary(中間容許空行)判斷是不是原文區
      let j = li + 1
      while (j < rawLines.length && rawLines[j].trim() === '') j++
      const sm = j < rawLines.length ? SUMMARY_LINE_RE.exec(rawLines[j]) : null
      if (detailsIsSource(detailsOpen[1] ?? '', sm?.[1] ?? '')) {
        out.push({ kind: 'sourceHead', indent: 0, spans: [], collapsed: !isOpen })
        numbered = 0
        swallowSummary = sm !== null && isOpen
      }
      if (!isOpen) skipDepth = 1 // 沒有 open 屬性 = 收合
      continue
    }
    if (DETAILS_CLOSE_RE.test(raw)) {
      while (bodyStart >= 0 && out.length > bodyStart && out[out.length - 1].kind === 'p' && out[out.length - 1].spans.length === 0) out.pop()
      bodyStart = -1
      continue
    }
    if (swallowSummary && raw.trim() === '') continue
    if (skipLeadingBlank) {
      if (raw.trim() === '') continue
      skipLeadingBlank = false
    }
    const summary = SUMMARY_LINE_RE.exec(raw)
    if (summary) {
      skipLeadingBlank = true
      if (swallowSummary) {
        swallowSummary = false
        bodyStart = out.length
        continue
      }
      // summary 那行照畫(它就是收合後看得到的標題,例如「原文」)
      out.push({ kind: 'p', indent: 0, spans: parseInline(summary[1].trim()) })
      bodyStart = out.length
      numbered = 0
      continue
    }
    const indentMatch = /^( *)/.exec(raw)
    const leadingSpaces = indentMatch?.[1].length ?? 0
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    const stripped = raw.slice(leadingSpaces)

    let kind: LineKind = 'p'
    let body = stripped
    let checked: boolean | undefined
    let numberedIndex: number | undefined

    if (DIVIDER_RE.test(stripped.trim())) {
      out.push({ kind: 'divider', indent: 0, spans: [] })
      numbered = 0
      continue
    }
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
    } else if (QUESTION_RE.test(stripped)) {
      // wikilink 在 DOM 是問題底下另一列的卡片小標籤,不在問題那行字裡:遠景只畫問題本身
      const text = (QUESTION_RE.exec(stripped)?.[1] ?? '').trim()
      const spans = parseInline(text.replace(QUESTION_ANSWER_G_RE, '').trim())
      if (indent > 0) {
        out.push({ kind: 'subQuestion', indent, spans })
      } else {
        questionNo += 1
        const refs = Array.from(text.matchAll(QUESTION_ANSWER_G_RE), (m) => m[1])
        out.push({ kind: 'question', indent, checked: refs.length > 0, numberedIndex: questionNo, refs, spans })
      }
      numbered = 0
      continue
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
