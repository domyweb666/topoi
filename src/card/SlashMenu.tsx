import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import type { CardboxBlockType } from './markdown'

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

interface Props {
  pos: { x: number; y: number }
  filter: string
  active: number
  onHover: (idx: number) => void
  onPick: (item: SlashItem) => void
}

// 用 portal 渲染到 document.body,避開 InfiniteCanvas 的 transform 影響 position:fixed
export function SlashMenu({ pos, filter, active, onHover, onPick }: Props) {
  const items = useMemo(() => filterSlashItems(filter), [filter])
  // 視口邊界保護
  const MENU_W = 240
  const MENU_H = 320
  const x = Math.min(pos.x, window.innerWidth - MENU_W - 8)
  const y = Math.min(pos.y, window.innerHeight - MENU_H - 8)
  return createPortal(
    <div className="cardbox-slash-menu" style={{ left: x, top: y }}>
      {items.length === 0 ? (
        <div className="cardbox-slash-empty">沒有符合的項目</div>
      ) : (
        items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            className={i === active ? 'is-active' : ''}
            onMouseEnter={() => onHover(i)}
            onMouseDown={(e) => {
              e.preventDefault() // 不讓編輯器失焦
              onPick(item)
            }}
          >
            <span className="cardbox-slash-icon">{item.icon}</span>
            <span className="cardbox-slash-label">{item.label}</span>
          </button>
        ))
      )}
    </div>,
    document.body,
  )
}
