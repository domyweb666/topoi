import type { CardRefElement, CardboxElement, CodeBlockElement, CustomText, LinkElement } from './types'
import { HIGHLIGHT_FROM_CODE } from './highlightColors'

type InlineChild = CustomText | CardRefElement | LinkElement

// 行內 markdown 解析
// 順序:**bold** → ==highlight== → ~~strike~~ → *italic* → `code` → [[wikilink]] → [text](url) → <autolink>
// highlight 支援可選色彩前綴 `[c]`,c ∈ g/y/b/p/o,預設 green
// link 順序在 wikilink 後:`[[id]]` 先試,失敗才試 `[text](url)`(避免吞掉 wikilink 的雙 `[`)
// 不處理 nested(*** 或 *_ 等)和跨行
const INLINE_RE =
  /(\*\*([^*\n]+?)\*\*|==(?:\[([gybpo])\])?([^=\n]+?)==|~~([^~\n]+?)~~|\*([^*\n]+?)\*|`([^`\n]+?)`|\[\[([a-zA-Z0-9_-]{6,})\]\]|\[([^\]\n]+?)\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>)/g

export function parseInlineText(text: string): InlineChild[] {
  const tokens: InlineChild[] = []
  let lastEnd = 0
  let m: RegExpExecArray | null
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > lastEnd) tokens.push({ text: text.slice(lastEnd, m.index) })
    if (m[2] !== undefined) tokens.push({ text: m[2], bold: true })
    else if (m[4] !== undefined) {
      // highlight:m[3] 是可選色彩前綴(g/y/b/p/o),m[4] 是內文。預設 green
      const colorChar = m[3]
      const color = colorChar ? HIGHLIGHT_FROM_CODE[colorChar] : 'green'
      tokens.push({ text: m[4], highlight: true, highlightColor: color })
    }
    else if (m[5] !== undefined) tokens.push({ text: m[5], strikethrough: true })
    else if (m[6] !== undefined) tokens.push({ text: m[6], italic: true })
    else if (m[7] !== undefined) tokens.push({ text: m[7], code: true })
    else if (m[8] !== undefined) {
      // wikilink:inline void Slate node(text 必須有空字串 children)
      tokens.push({
        type: 'card-ref',
        targetId: m[8],
        children: [{ text: '' }],
      })
    }
    else if (m[9] !== undefined && m[10] !== undefined) {
      // [text](url):inline 非 void;text 直接當 children,允許後續編輯
      tokens.push({
        type: 'link',
        url: m[10],
        children: [{ text: m[9] }],
      })
    }
    else if (m[11] !== undefined) {
      // <url> autolink:text === url
      tokens.push({
        type: 'link',
        url: m[11],
        children: [{ text: m[11] }],
      })
    }
    lastEnd = m.index + m[0].length
  }
  if (lastEnd < text.length) tokens.push({ text: text.slice(lastEnd) })
  // Slate 規則:inline 元素(void 或非 void)前後必須各有一個 text node(不然 selection 會壞)
  // 若整段就一個 inline,前後補空 text;若 token 流不是「text-開頭/結尾」也補
  if (tokens.length === 0) tokens.push({ text: '' })
  if ('type' in tokens[0]) tokens.unshift({ text: '' })
  if ('type' in tokens[tokens.length - 1]) tokens.push({ text: '' })
  // 兩個 inline 相鄰之間補一個空 text(card-ref / link 都算)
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

// toggle list:HTML <details> 容器
//   <details open>     ← collapsed=false(展開)
//   <details>          ← collapsed=true(折疊)
//   <summary>標題</summary>
//   ...任意 block...
//   </details>
// 不允許巢狀:遇到內層 <details> 視為純文字 paragraph
const DETAILS_OPEN_RE = /^\s*<details(\s+open)?\s*>\s*$/i
const DETAILS_CLOSE_RE = /^\s*<\/details>\s*$/i
const SUMMARY_LINE_RE = /^\s*<summary>(.*)<\/summary>\s*$/i

// GFM table 對齊行:|---|---|... 或 | :---: | :---|
const TABLE_ALIGN_RE = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/

function isTableHeaderLine(line: string): boolean {
  return /^\|.*\|$/.test(line.trim()) || /^\|/.test(line.trim())
}

// lang 只在有 info string 時才寫進 element,讓裸 fence 的節點形狀跟過去完全一致
function codeBlock(buffer: string[], lang: string): CodeBlockElement {
  const el: CodeBlockElement = { type: 'code-block', children: [{ text: buffer.join('\n') }] }
  if (lang) el.lang = lang
  return el
}

export function parse(md: string): CardboxElement[] {
  const lines = md.length === 0 ? [''] : md.split('\n')
  const result: CardboxElement[] = []
  let inCode = false
  let codeLang = ''
  let codeBuffer: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (inCode) {
      if (line.trim() === '```') {
        result.push(codeBlock(codeBuffer, codeLang))
        inCode = false
        codeBuffer = []
      } else {
        codeBuffer.push(line)
      }
      continue
    }
    // 開欄接受 ```lang 帶 info string(H9:只認裸 ``` 會把 ```js 當段落,
    // 之後關欄的 ``` 反而開欄,fence 後整份內容被吞進 code block)。
    // info string 不得含反引號(CommonMark 規則,避免行內 ```code``` 被誤當開欄);
    // 關欄維持只認裸 ```(上面 inCode 分支)。
    const trimmed = line.trim()
    if (trimmed.startsWith('```') && !trimmed.slice(3).includes('`')) {
      inCode = true
      codeLang = trimmed.slice(3).trim()
      continue
    }
    // toggle list:吃 <details>...</details> 整段(不允許巢狀)
    const detailsOpen = DETAILS_OPEN_RE.exec(line)
    if (detailsOpen) {
      const collapsed = !detailsOpen[1] // 沒 ` open` → 折疊
      // 找下一個非空行當 summary,失敗則用空 summary
      let j = i + 1
      let summaryText = ''
      while (j < lines.length && lines[j].trim() === '') j++
      if (j < lines.length) {
        const sm = SUMMARY_LINE_RE.exec(lines[j])
        if (sm) {
          summaryText = sm[1]
          j++
        }
      }
      // 收集到匹配的 </details>。要做括號平衡,否則巢狀 <details> 會
      // 讓外層提早被內層的 </details> 收掉(殘留外層 </details> 變成怪 paragraph)
      const innerLines: string[] = []
      let depth = 1
      while (j < lines.length && depth > 0) {
        if (DETAILS_OPEN_RE.test(lines[j])) depth++
        else if (DETAILS_CLOSE_RE.test(lines[j])) {
          depth--
          if (depth === 0) break
        }
        innerLines.push(lines[j])
        j++
      }
      // trim 內容前後空行,避免變成多餘空 paragraph
      while (innerLines.length && innerLines[0].trim() === '') innerLines.shift()
      while (innerLines.length && innerLines[innerLines.length - 1].trim() === '') innerLines.pop()
      const innerBlocks = innerLines.length > 0 ? parse(innerLines.join('\n')) : []
      // 過濾掉內層的 toggle(防呆;不允許巢狀,塞進去就降級為 paragraph)
      const safeChildren: CardboxElement[] = innerBlocks.map((b) =>
        b.type === 'toggle'
          ? { type: 'paragraph', children: parseInlineText('（toggle 不支援巢狀,內容已展平）') }
          : b,
      )
      // toggle 要至少一個 block child,不然 Slate 會 normalize 出問題
      if (safeChildren.length === 0) {
        safeChildren.push({ type: 'paragraph', children: [{ text: '' }] })
      }
      result.push({
        type: 'toggle',
        collapsed,
        children: [
          { type: 'toggle-summary', children: parseInlineText(summaryText) },
          ...safeChildren,
        ] as [import('./types').ToggleSummaryElement, ...CardboxElement[]],
      })
      // 跳過 </details> 那行
      i = j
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
    result.push(codeBlock(codeBuffer, codeLang))
  }
  return result
}
