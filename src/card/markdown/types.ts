import type { BaseEditor, BaseRange } from 'slate'
import type { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'

// 卡片內 markdown ↔ Slate 的型別
// 階段 5 起 inline marks(bold/italic/code)是 Slate mark 不是文字
// 編輯時看不到 ** / * / ` 標記符,跟預覽渲染 0 誤差

// highlight 可選 5 種底色,預設 green。
// markdown 表現:預設 `==xxx==`;非預設用 `==[c]xxx==`,c ∈ {y,b,p,o}
// (g 是預設不必標)
export type HighlightColor = 'green' | 'yellow' | 'blue' | 'pink' | 'orange'

export type CustomText = {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
  highlightColor?: HighlightColor
  // 階段 6:浮動工具列加上的 marks。strikethrough 走 GFM `~~xxx~~`,
  // underline 不在 Markdown 標準內,只在編輯期保留(序列化會丟失)
  strikethrough?: boolean
  underline?: boolean
  // F4:Cmd+F 搜尋用,decorate 動態套上,不存進 markdown
  searchHit?: boolean
  searchActive?: boolean
}

// inline children 可以混 text + card-ref(B5)+ link(F2)。在 type 定義拆檔時宣告,
// 避免循環 type 引用後面才宣告 CardRefElement / LinkElement
type InlineChild = CustomText | CardRefElement | LinkElement
export type ParagraphElement = { type: 'paragraph'; children: InlineChild[] }
export type Heading1Element = { type: 'heading-1'; children: InlineChild[] }
export type Heading2Element = { type: 'heading-2'; children: InlineChild[] }
export type Heading3Element = { type: 'heading-3'; children: InlineChild[] }
export type ListItemElement = {
  type: 'list-item'
  indent?: number
  children: InlineChild[]
}
// numbered-list-item:序號渲染時自己重算(讀同一卡內前面連續 numbered 算第幾個)
// 共用 indent 概念,跟 list-item 排版規則一致
export type NumberedListItemElement = {
  type: 'numbered-list-item'
  indent?: number
  children: InlineChild[]
}
// todo-item:checkbox 狀態存在 element 上,點 checkbox 用 setNodes 切換
export type TodoItemElement = {
  type: 'todo-item'
  checked: boolean
  indent?: number
  children: InlineChild[]
}
export type BlockQuoteElement = { type: 'block-quote'; children: InlineChild[] }
// card-ref:inline void。展示成紫色 chip,顯示目標卡 md 第一行。
// children 必須有空 text 滿足 Slate void node 要求。
export type CardRefElement = {
  type: 'card-ref'
  targetId: string
  children: [CustomText]
}
// link:inline(非 void)。children 是可見的 link 文字,可能跟 url 不同(`[text](url)`)。
// 也支援 autolink `<url>` / 純 URL,這兩種 text === url。
// 為什麼不做 void:link 內文字要可選取、可編輯、可刪改;void 會把整段當原子。
export type LinkElement = {
  type: 'link'
  url: string
  children: CustomText[]
}
// table 為 void block,內容存純 markdown(GFM 連續 |...|)。退化方案:
// Slate 巢狀 cell + IME + selection tracking 邊界太多,改成「整塊 = 一段 raw md,
// 雙擊變 textarea 編輯」。在 commit message 標明取捨。children 必須有一個空 text
// 滿足 Slate void node 要求。
export type TableElement = {
  type: 'table'
  raw: string
  children: [CustomText]
}
// lang:code fence 的 info string(```js 的 "js"),只為 round-trip 保留,不做語法高亮
export type CodeBlockElement = { type: 'code-block'; lang?: string; children: CustomText[] }

// divider:分隔線。void block(沒有可編輯內容),markdown 寫成 `---`。
// 為什麼要獨立 block 而不是「內容是 --- 的 paragraph」:分隔線是結構,
// 上下兩區(筆記 / 原文)的界線要能被排版、匯出、遠景渲染各自認得。
// children 必須有一個空 text 滿足 Slate void node 要求。
export type DividerElement = {
  type: 'divider'
  children: [CustomText]
}

// toggle-summary:toggle 的標題行,inline children(可含 bold/italic/card-ref 等)
// 抽成獨立 element 是因為 Slate 限制:同一個 element 的 children 必須全 inline 或全 block
export type ToggleSummaryElement = {
  type: 'toggle-summary'
  children: InlineChild[]
}
// toggle:折疊容器。第一個 child 必為 toggle-summary,後續為任意 block(不准巢狀 toggle)
// collapsed 狀態存進 markdown(<details open> vs <details>),不存進 metadata
export type ToggleElement = {
  type: 'toggle'
  collapsed?: boolean
  children: [ToggleSummaryElement, ...CardboxElement[]]
}

export type CardboxElement =
  | ParagraphElement
  | Heading1Element
  | Heading2Element
  | Heading3Element
  | ListItemElement
  | NumberedListItemElement
  | TodoItemElement
  | TableElement
  | CardRefElement
  | LinkElement
  | BlockQuoteElement
  | CodeBlockElement
  | DividerElement
  | ToggleElement
  | ToggleSummaryElement

export type CardboxRange = BaseRange & {
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
  highlightColor?: HighlightColor
  strikethrough?: boolean
  underline?: boolean
  searchHit?: boolean
  searchActive?: boolean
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
