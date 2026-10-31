import type { CardRefElement, CardboxElement, CodeBlockElement, CustomText, LinkElement } from './types'
import { HIGHLIGHT_FROM_CODE } from './highlightColors'

type InlineChild = CustomText | CardRefElement | LinkElement

// 行內 markdown 解析(遞迴)
// 順序:***bold+italic*** → **bold** → ==highlight== → ~~strike~~ → *italic* → `code`
//       → [[wikilink]] → [text](url) → <autolink>
// highlight 支援可選色彩前綴 `[c]`,c ∈ g/y/b/p/o,預設 green
// link 順序在 wikilink 後:`[[id]]` 先試,失敗才試 `[text](url)`(避免吞掉 wikilink 的雙 `[`)
//
// 為什麼要遞迴:序列化是「內到外」層層包起來的(code → italic → strike → highlight → bold),
// 所以「粗體 + 螢光」會寫成 `**==字==**`。舊版是平的一層 regex,只會比到最外層的 **,
// 內層的 ==…== 原封不動變成字面文字 —— 畫面上就是螢光消失、`==` 直接顯示出來。
// 現在比到一個 mark 就把它的內文再丟回同一支解析,marks 疊上去,任意組合都能還原。
//
// `***x***` 為什麼要獨立一條:bold(**)和 italic(*)共用星號,`***x***` 同時是
// 「粗體包斜體」和「斜體包粗體」,靠一般 delimiter 比對無解(CommonMark 得跑
// delimiter-run 演算法)。序列化端只會產生這一種形狀,所以直接特判掉最省事。
// bold 的內文放寬成「非貪婪、不跨行」才吃得下巢狀的 `*` / `` ` ``,例如 `**==*字*==**`。
const MAX_MARK_DEPTH = 6

// 每次呼叫都拿新的 regex:帶 g 旗標的 RegExp 有 lastIndex 狀態,
// 遞迴共用同一個實例會互相踩到對方的掃描位置
function inlineRe(): RegExp {
  return /(\*\*\*([^\n]+?)\*\*\*|\*\*([^\n]+?)\*\*|==(?:\[([gybpo])\])?([^=\n]+?)==|~~([^~\n]+?)~~|\*([^*\n]+?)\*|`([^`\n]+?)`|\[\[([a-zA-Z0-9_-]{6,})\]\]|\[([^\]\n]+?)\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>)/g
}

// 已經累積在外層的 marks(不含 text 本身)
type MarkSet = Omit<CustomText, 'text'>

function parseInlineInto(
  out: InlineChild[],
  text: string,
  marks: MarkSet,
  depth: number,
): void {
  if (text.length === 0) return
  // 深度上限:防禦性的,正常內容疊不到 6 層(每層至少吃掉前後各 1 個標記符)
  if (depth >= MAX_MARK_DEPTH) {
    out.push({ ...marks, text })
    return
  }
  const re = inlineRe()
  let lastEnd = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastEnd) out.push({ ...marks, text: text.slice(lastEnd, m.index) })
    if (m[2] !== undefined) {
      parseInlineInto(out, m[2], { ...marks, bold: true, italic: true }, depth + 1)
    } else if (m[3] !== undefined) {
      parseInlineInto(out, m[3], { ...marks, bold: true }, depth + 1)
    } else if (m[5] !== undefined) {
      // highlight:m[4] 是可選色彩前綴(g/y/b/p/o),m[5] 是內文。預設 green
      const colorChar = m[4]
      const color = colorChar ? HIGHLIGHT_FROM_CODE[colorChar] : 'green'
      parseInlineInto(out, m[5], { ...marks, highlight: true, highlightColor: color }, depth + 1)
    } else if (m[6] !== undefined) {
      parseInlineInto(out, m[6], { ...marks, strikethrough: true }, depth + 1)
    } else if (m[7] !== undefined) {
      parseInlineInto(out, m[7], { ...marks, italic: true }, depth + 1)
    } else if (m[8] !== undefined) {
      // code 內文是字面值,不再往下解析(裡面的 * 和 = 是程式碼不是標記)
      out.push({ ...marks, text: m[8], code: true })
    } else if (m[9] !== undefined) {
      // wikilink:inline void Slate node(text 必須有空字串 children)
      out.push({ type: 'card-ref', targetId: m[9], children: [{ text: '' }] })
    } else if (m[10] !== undefined && m[11] !== undefined) {
      // [text](url):inline 非 void;text 直接當 children,允許後續編輯。
      // 不把外層 marks 套進 link children —— 序列化端 link 分支不寫 marks,
      // 套了會變成「畫面看得到、存檔就掉」的假象
      out.push({ type: 'link', url: m[11], children: [{ text: m[10] }] })
    } else if (m[12] !== undefined) {
      // <url> autolink:text === url
      out.push({ type: 'link', url: m[12], children: [{ text: m[12] }] })
    }
    lastEnd = m.index + m[0].length
  }
  if (lastEnd < text.length) out.push({ ...marks, text: text.slice(lastEnd) })
}

export function parseInlineText(text: string): InlineChild[] {
  const tokens: InlineChild[] = []
  parseInlineInto(tokens, text, {}, 0)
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
  // 分隔線:整行只有 3 個以上的 -(CommonMark thematic break)。
  // 要在 list-item 之前測 —— `- ` 開頭的判斷吃不到 `---`,但擺前面語意比較清楚
  if (/^-{3,}$/.test(stripped.trim())) {
    return { type: 'divider', children: [{ text: '' }] }
  }
  // question-item(問題集的一條問題)跟 todo 一樣要在 list-item 之前測
  const question = /^- \[\?\] ?(.*)$/.exec(stripped)
  if (question) {
    const indent = Math.min(4, Math.floor(leadingSpaces / 2))
    return {
      type: 'question-item',
      indent,
      children: parseInlineText(question[1]),
    }
  }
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

// toggle list / 原文區:兩者落地都是 HTML <details> 容器
//   <details open>                      ← 一般 toggle,展開
//   <details>                           ← 一般 toggle,折疊
//   <details open data-topoi="source">  ← 原文區(卡片模板的下半部)
//   <summary>標題</summary>
//   ...任意 block...
//   </details>
// 不允許巢狀:遇到內層 <details> 視為純文字 paragraph
// 匯出給 noteStatus.ts 共用:「哪一段算原文區」只能有一套判準
export const DETAILS_OPEN_RE = /^\s*<details\b([^>]*)>\s*$/i
export const DETAILS_CLOSE_RE = /^\s*<\/details>\s*$/i
export const SUMMARY_LINE_RE = /^\s*<summary>(.*)<\/summary>\s*$/i

function detailsIsOpen(attrs: string): boolean {
  return /\bopen\b/i.test(attrs)
}
// 認原文區的兩條規則:
//  1. 有 data-topoi="source" 屬性(本 app 寫出來的)
//  2. summary 剛好是「原文」—— 讓多米在這個功能之前手動做的 toggle 自動升級,
//     不用回頭一張張改。誤判的代價只是那個 toggle 變成固定原文區,可接受
export function detailsIsSource(attrs: string, summary: string): boolean {
  return /data-topoi\s*=\s*["']?source/i.test(attrs) || summary.trim() === '原文'
}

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

// 問題模組:從第一條頂層問題起到文件尾的區塊(原文區除外)收進一個 question-set 容器,
// 原文區留在頂層、排在容器後面(2026-11-01)。只在頂層做,details 裡的問題行就只是一條問題。
// 「到文件尾」是刻意的:模組是卡片的第三格,後面不該再有東西;有的話就當成模組的一部分
export function groupQuestionSet(blocks: CardboxElement[]): CardboxElement[] {
  const q = blocks.findIndex((b) => b.type === 'question-item')
  if (q < 0) return blocks
  const tail = blocks.slice(q)
  const inside = tail.filter((b) => b.type !== 'source')
  const sources = tail.filter((b) => b.type === 'source')
  return [...blocks.slice(0, q), { type: 'question-set', children: inside }, ...sources]
}

export function parse(md: string): CardboxElement[] {
  return groupQuestionSet(parseBlocks(md))
}

function parseBlocks(md: string): CardboxElement[] {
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
      const attrs = detailsOpen[1] ?? ''
      const collapsed = !detailsIsOpen(attrs) // 沒 ` open` → 折疊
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
      const innerBlocks = innerLines.length > 0 ? parseBlocks(innerLines.join('\n')) : []
      // 過濾掉內層的 toggle / 原文區(防呆;不允許巢狀,塞進去就降級為 paragraph)
      const safeChildren: CardboxElement[] = innerBlocks.map((b) =>
        b.type === 'toggle' || b.type === 'source'
          ? { type: 'paragraph', children: parseInlineText('（toggle 不支援巢狀,內容已展平）') }
          : b,
      )
      // 要至少一個 block child,不然 Slate 會 normalize 出問題
      if (safeChildren.length === 0) {
        safeChildren.push({ type: 'paragraph', children: [{ text: '' }] })
      }
      if (detailsIsSource(attrs, summaryText)) {
        // 原文區:標題固定由渲染端畫,不吃 summary 內容
        result.push({ type: 'source', collapsed, children: safeChildren })
      } else {
        result.push({
          type: 'toggle',
          collapsed,
          children: [
            { type: 'toggle-summary', children: parseInlineText(summaryText) },
            ...safeChildren,
          ] as [import('./types').ToggleSummaryElement, ...CardboxElement[]],
        })
      }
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
