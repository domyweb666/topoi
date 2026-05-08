import { memo, useMemo } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useCardStore } from '../store/cardStore'
import { useLinkDraft } from './linkDraft'
import { useLinkSelection } from './linkSelection'
import { useLinkStore } from './linkStore'

interface Props {
  visibleCardIds: string[]
}

// 立方貝茲曲線。主軸是水平就用水平切線,偏垂直就改用垂直切線。
// 控制點偏移 = max(|主軸距離| × 0.5, 40),避免兩卡距離很近時控制點塌陷成直線
function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1
  const dy = y2 - y1
  if (Math.abs(dx) >= Math.abs(dy)) {
    const off = Math.sign(dx || 1) * Math.max(Math.abs(dx) * 0.5, 40)
    return `M ${x1},${y1} C ${x1 + off},${y1} ${x2 - off},${y2} ${x2},${y2}`
  }
  const off = Math.sign(dy || 1) * Math.max(Math.abs(dy) * 0.5, 40)
  return `M ${x1},${y1} C ${x1},${y1 + off} ${x2},${y2 - off} ${x2},${y2}`
}

function LinkRendererImpl({ visibleCardIds }: Props) {
  const links = useLinkStore((s) => s.links)
  const placements = useCardStore((s) => s.placements)
  const selectedLinkId = useLinkSelection((s) => s.selectedLinkId)

  // 拆三個 selector 避免每次回傳新 object 觸發無窮 re-render
  const draftFromId = useLinkDraft((s) => s.fromId)
  const draftToX = useLinkDraft((s) => s.toX)
  const draftToY = useLinkDraft((s) => s.toY)

  const visibleSet = useMemo(() => new Set(visibleCardIds), [visibleCardIds])

  const lines = useMemo(() => {
    const out: { id: string; d: string }[] = []
    links.forEach((link) => {
      if (!visibleSet.has(link.fromId) && !visibleSet.has(link.toId)) return
      const from = placements.get(link.fromId)
      const to = placements.get(link.toId)
      if (!from || !to) return
      const x1 = from.x + from.width / 2
      const y1 = from.y + from.height / 2
      const x2 = to.x + to.width / 2
      const y2 = to.y + to.height / 2
      out.push({ id: link.id, d: bezierPath(x1, y1, x2, y2) })
    })
    return out
  }, [links, placements, visibleSet])

  const draftPath = useMemo(() => {
    if (!draftFromId) return null
    const from = placements.get(draftFromId)
    if (!from) return null
    return bezierPath(from.x + from.width / 2, from.y + from.height / 2, draftToX, draftToY)
  }, [draftFromId, draftToX, draftToY, placements])

  const onLinkClick = (id: string) => (e: ReactMouseEvent<SVGElement>) => {
    e.stopPropagation()
    useLinkSelection.getState().select(id)
  }

  return (
    <svg
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        overflow: 'visible',
        pointerEvents: 'none',
      }}
    >
      {lines.map((l) => {
        const selected = l.id === selectedLinkId
        return (
          <g key={l.id} data-link={l.id} onClick={onLinkClick(l.id)}>
            {/* 隱形粗線給點擊用,變大命中區避免細線難按 */}
            <path
              d={l.d}
              stroke="transparent"
              strokeWidth={14}
              fill="none"
              style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
            />
            {/* 視覺線 */}
            <path
              d={l.d}
              stroke={selected ? '#4a9eff' : '#a0a8b0'}
              strokeWidth={selected ? 2.5 : 1.5}
              fill="none"
              pointerEvents="none"
            />
          </g>
        )
      })}
      {draftPath && (
        <path
          d={draftPath}
          stroke="#4a9eff"
          strokeWidth={2}
          strokeDasharray="6 4"
          fill="none"
          pointerEvents="none"
        />
      )}
    </svg>
  )
}

export const LinkRenderer = memo(LinkRendererImpl)
