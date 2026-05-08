import { memo } from 'react'
import type { Card } from '../store/cardStore'

// 階段 1 純靜態視圖。階段 2 會加上「editingCardId === id 時改掛 CardEditor」分支
function CardViewImpl({ card }: { card: Card }) {
  return (
    <div
      data-card={card.id}
      style={{
        position: 'absolute',
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
      }}
      className="cardbox-card"
    >
      <div className="cardbox-card-body">{card.md}</div>
    </div>
  )
}

export const CardView = memo(CardViewImpl)
