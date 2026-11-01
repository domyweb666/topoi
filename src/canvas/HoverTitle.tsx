import { useCardStore } from '../store/cardStore'
import { wayfindingTitle } from './cardCanvasWayfinding'
import { useHoverTitle } from './hoverTitleStore'

// 結構層懸停提示:固定在螢幕上的一小塊 DOM,跟著游標走(第 4 期)。
// 不吃滑鼠事件,底下的拖卡 / 拉線照常
export function HoverTitle() {
  const id = useHoverTitle((s) => s.id)
  const x = useHoverTitle((s) => s.x)
  const y = useHoverTitle((s) => s.y)
  const card = useCardStore((s) => (id ? s.cards.get(id) : undefined))
  if (!card) return null
  const title = wayfindingTitle(card).text || '(空白卡片)'
  return (
    <div
      className="cardbox-hover-title"
      role="tooltip"
      style={{
        position: 'absolute',
        left: x + 12,
        top: y + 16,
        // 長標題換行(多米 11-01:不要一整行很長)
        maxWidth: 220,
        padding: '4px 8px',
        borderRadius: 6,
        background: '#fff',
        color: 'var(--hb-text, #1d1d1f)',
        border: '1px solid var(--hb-border, rgba(0, 0, 0, 0.1))',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.12)',
        font: '600 12px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        pointerEvents: 'none',
        zIndex: 20,
      }}
    >
      {title}
    </div>
  )
}
