import { memo, useMemo } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useLinkDraft } from './linkDraft'
import { useLinkSelection } from './linkSelection'
import { useLinkStore } from './linkStore'

// 從 placement 中心,沿 (towardX, towardY) 方向找到卡片矩形邊界上的點
// 用來讓連線從卡片邊緣出發,不是從中心穿過去
function rectBoundary(p: CardPlacement, towardX: number, towardY: number) {
  const cx = p.x + p.width / 2
  const cy = p.y + p.height / 2
  const dx = towardX - cx
  const dy = towardY - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const hw = p.width / 2
  const hh = p.height / 2
  const tx = dx === 0 ? Infinity : hw / Math.abs(dx)
  const ty = dy === 0 ? Infinity : hh / Math.abs(dy)
  const t = Math.min(tx, ty)
  return { x: cx + dx * t, y: cy + dy * t }
}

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
      const fromCx = from.x + from.width / 2
      const fromCy = from.y + from.height / 2
      const toCx = to.x + to.width / 2
      const toCy = to.y + to.height / 2
      // 從來源卡邊緣朝目標中心,從目標卡邊緣朝來源中心
      const s = rectBoundary(from, toCx, toCy)
      const e = rectBoundary(to, fromCx, fromCy)
      out.push({ id: link.id, d: bezierPath(s.x, s.y, e.x, e.y) })
    })
    return out
  }, [links, placements, visibleSet])

  const draftPath = useMemo(() => {
    if (!draftFromId) return null
    const from = placements.get(draftFromId)
    if (!from) return null
    // 拖線時從來源卡邊緣朝游標位置出發
    const s = rectBoundary(from, draftToX, draftToY)
    return bezierPath(s.x, s.y, draftToX, draftToY)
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
      <defs>
        {/* 三角實心箭頭,跟線顏色一致(stroke=currentColor 在 SVG 不通用,只好兩版顏色) */}
        <marker
          id="cardbox-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#a0a8b0" />
        </marker>
        <marker
          id="cardbox-arrow-active"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c5cff" />
        </marker>
        <marker
          id="cardbox-arrow-draft"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c5cff" />
        </marker>
      </defs>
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
            {/* 視覺線 + 箭頭 */}
            <path
              d={l.d}
              stroke={selected ? '#7c5cff' : '#a0a8b0'}
              strokeWidth={selected ? 2.5 : 1.5}
              fill="none"
              pointerEvents="none"
              markerEnd={selected ? 'url(#cardbox-arrow-active)' : 'url(#cardbox-arrow)'}
            />
          </g>
        )
      })}
      {draftPath && (
        <path
          d={draftPath}
          stroke="#7c5cff"
          strokeWidth={2}
          fill="none"
          pointerEvents="none"
          markerEnd="url(#cardbox-arrow-draft)"
        />
      )}
    </svg>
  )
}

export const LinkRenderer = memo(LinkRendererImpl)
