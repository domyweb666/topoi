import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useCardStore } from '../store/cardStore'
import { searchFulltext } from '../search/fulltext'
import { previewLabel } from './CardRefChip'

// `[[` typing 後跳出的卡片搜尋選單,類似 SlashMenu
// query 是 [[ 後面打的字;空 query 時顯示最近編輯的卡

export type CardRefHit = {
  id: string
  label: string
}

export function searchCardRef(query: string, limit = 8): CardRefHit[] {
  const cards = useCardStore.getState().cards
  if (!query) {
    // 空 query:列最近 updatedAt 的卡(8 張)
    return Array.from(cards.values())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map((c) => ({ id: c.id, label: previewLabel(c.md) }))
  }
  const hits = searchFulltext(query, limit)
  return hits.map((h) => {
    const md = cards.get(h.id)?.md
    return { id: h.id, label: previewLabel(md) }
  })
}

interface Props {
  pos: { x: number; y: number }
  query: string
  active: number
  onHover: (idx: number) => void
  onPick: (hit: CardRefHit) => void
}

export function CardRefMenu({ pos, query, active, onHover, onPick }: Props) {
  const items = useMemo(() => searchCardRef(query, 8), [query])
  const MENU_W = 280
  const MENU_H = 300
  const x = Math.min(pos.x, window.innerWidth - MENU_W - 8)
  const y = Math.min(pos.y, window.innerHeight - MENU_H - 8)
  return createPortal(
    <div className="cardbox-cardref-menu" style={{ left: x, top: y }}>
      {items.length === 0 ? (
        <div className="cardbox-slash-empty">沒有符合的卡片</div>
      ) : (
        items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            className={i === active ? 'is-active' : ''}
            onMouseEnter={() => onHover(i)}
            onMouseDown={(e) => {
              e.preventDefault()
              onPick(item)
            }}
          >
            <span className="cardbox-cardref-id">{item.id.slice(0, 6)}</span>
            <span className="cardbox-cardref-label">{item.label}</span>
          </button>
        ))
      )}
    </div>,
    document.body,
  )
}
