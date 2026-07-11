import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { filterSlashItems, type SlashItem } from './slashItems'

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
