import type { CardboxBlockType } from './markdown'

// Slash 選單的項目資料 + 過濾邏輯。
// 從 SlashMenu.tsx 拆出來:元件檔只留元件,fast refresh 才不會整頁 reload

export type SlashItem = {
  id: string
  label: string
  icon: string
  type: CardboxBlockType
}

export const SLASH_ITEMS: SlashItem[] = [
  { id: 'text', label: 'Text', icon: 'Aa', type: 'paragraph' },
  { id: 'h1', label: 'Heading 1', icon: 'H1', type: 'heading-1' },
  { id: 'h2', label: 'Heading 2', icon: 'H2', type: 'heading-2' },
  { id: 'h3', label: 'Heading 3', icon: 'H3', type: 'heading-3' },
  { id: 'bullet', label: 'Bullet list', icon: '•', type: 'list-item' },
  { id: 'numbered', label: 'Numbered list', icon: '1.', type: 'numbered-list-item' },
  { id: 'todo', label: 'To-do list', icon: '☐', type: 'todo-item' },
  { id: 'toggle', label: 'Toggle list', icon: '▶', type: 'toggle' },
  { id: 'table', label: 'Table 3×3', icon: '⊞', type: 'table' },
  { id: 'divider', label: 'Divider 分隔線', icon: '—', type: 'divider' },
  { id: 'source', label: '原文區', icon: '❝', type: 'source' },
  { id: 'quote', label: 'Quote', icon: '“', type: 'block-quote' },
  { id: 'code', label: 'Code block', icon: '</>', type: 'code-block' },
]

export function filterSlashItems(filter: string): SlashItem[] {
  if (!filter) return SLASH_ITEMS
  const f = filter.toLowerCase()
  return SLASH_ITEMS.filter(
    (item) => item.label.toLowerCase().includes(f) || item.id.toLowerCase().includes(f),
  )
}
