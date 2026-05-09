import type { BaseEditor, BaseRange } from 'slate'
import type { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'

// 卡片內 markdown ↔ Slate 的型別
// 階段 5 起 inline marks(bold/italic/code)是 Slate mark 不是文字
// 編輯時看不到 ** / * / ` 標記符,跟預覽渲染 0 誤差

export type CustomText = {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
  // 階段 6:浮動工具列加上的 marks。strikethrough 走 GFM `~~xxx~~`,
  // underline 不在 Markdown 標準內,只在編輯期保留(序列化會丟失)
  strikethrough?: boolean
  underline?: boolean
}

// inline children 可以混 text + card-ref(B5)。在 type 定義拆檔時宣告,
// 避免循環 type 引用後面才宣告 CardRefElement
type InlineChild = CustomText | CardRefElement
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
// table 為 void block,內容存純 markdown(GFM 連續 |...|)。退化方案:
// Slate 巢狀 cell + IME + selection tracking 邊界太多,改成「整塊 = 一段 raw md,
// 雙擊變 textarea 編輯」。在 commit message 標明取捨。children 必須有一個空 text
// 滿足 Slate void node 要求。
export type TableElement = {
  type: 'table'
  raw: string
  children: [CustomText]
}
export type CodeBlockElement = { type: 'code-block'; children: CustomText[] }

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
  | BlockQuoteElement
  | CodeBlockElement

export type CardboxRange = BaseRange & {
  bold?: boolean
  italic?: boolean
  code?: boolean
  highlight?: boolean
  strikethrough?: boolean
  underline?: boolean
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
