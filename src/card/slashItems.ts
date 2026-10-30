import type { CardboxBlockType } from './markdown'

// Slash 選單的項目資料 + 過濾邏輯。
// 從 SlashMenu.tsx 拆出來:元件檔只留元件,fast refresh 才不會整頁 reload

export type SlashItem = {
  id: string
  label: string
  icon: string
  // 二選一:type = 把當前 block 換成這種類型;insert = 在游標處插入這段文字
  type?: CardboxBlockType
  insert?: string
  // insert 之後游標往回退幾個字(成對符號要停在中間)
  caretBack?: number
}

export const SLASH_ITEMS: SlashItem[] = [
  { id: 'text', label: 'Text', icon: 'Aa', type: 'paragraph' },
  { id: 'h1', label: 'Heading 1', icon: 'H1', type: 'heading-1' },
  { id: 'h2', label: 'Heading 2', icon: 'H2', type: 'heading-2' },
  { id: 'h3', label: 'Heading 3', icon: 'H3', type: 'heading-3' },
  { id: 'bullet', label: 'Bullet list', icon: '•', type: 'list-item' },
  { id: 'numbered', label: 'Numbered list', icon: '1.', type: 'numbered-list-item' },
  { id: 'todo', label: 'To-do list', icon: '☐', type: 'todo-item' },
  { id: 'question', label: '問題 Question', icon: '?', type: 'question-item' },
  { id: 'toggle', label: 'Toggle list', icon: '▶', type: 'toggle' },
  { id: 'table', label: 'Table 3×3', icon: '⊞', type: 'table' },
  { id: 'divider', label: 'Divider 分隔線', icon: '—', type: 'divider' },
  { id: 'source', label: '原文區', icon: '❝', type: 'source' },
  { id: 'quote', label: 'Quote', icon: '“', type: 'block-quote' },
  { id: 'code', label: 'Code block', icon: '</>', type: 'code-block' },
]

// 常用符號(多米 2026-09-12):`/=` 叫出來挑。
// 成對的插入後游標停中間;label 帶名字讓 `/=書` 這種也篩得到
export const SYMBOL_ITEMS: SlashItem[] = [
  { id: 'sym-book', label: '書名號 《》', icon: '《》', insert: '《》', caretBack: 1 },
  { id: 'sym-title', label: '篇名號 〈〉', icon: '〈〉', insert: '〈〉', caretBack: 1 },
  { id: 'sym-quote', label: '引號 「」', icon: '「」', insert: '「」', caretBack: 1 },
  { id: 'sym-dquote', label: '雙引號 “”', icon: '“”', insert: '“”', caretBack: 1 },
  { id: 'sym-dash', label: '破折號 ——', icon: '——', insert: '——' },
  { id: 'sym-arrow', label: '箭頭 →', icon: '→', insert: '→' },
  { id: 'sym-turn', label: '轉折箭頭 ⤷', icon: '⤷', insert: '⤷' },
  { id: 'sym-bar', label: '色塊 ▌', icon: '▌', insert: '▌' },
  { id: 'sym-dot', label: '圓點 •', icon: '•', insert: '•' },
  { id: 'sym-disc', label: '實心圓 ●', icon: '●', insert: '●' },
  { id: 'sym-dots', label: '分隔 • • •', icon: '•••', insert: '• • •' },
]

// 篩選規則:
// - filter 以「=」開頭 → 只列符號,剩下的字再篩符號名(`/=箭` → 箭頭)
// - 否則列 block 項目 + 名字對得上的符號(`/書名` 也找得到書名號)
export function filterSlashItems(filter: string): SlashItem[] {
  if (!filter) return SLASH_ITEMS
  if (filter.startsWith('=')) {
    const rest = filter.slice(1)
    return rest ? SYMBOL_ITEMS.filter((s) => s.label.includes(rest)) : SYMBOL_ITEMS
  }
  const f = filter.toLowerCase()
  const blocks = SLASH_ITEMS.filter(
    (item) => item.label.toLowerCase().includes(f) || item.id.toLowerCase().includes(f),
  )
  const symbols = SYMBOL_ITEMS.filter((s) => s.label.includes(filter))
  return [...blocks, ...symbols]
}
