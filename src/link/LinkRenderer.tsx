import { memo, useEffect, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkDraft } from './linkDraft'
import { useLinkSelection } from './linkSelection'
import { useLinkStore } from './linkStore'

// 摺疊時實際 DOM 高度(對齊 CardView 的 COLLAPSED_HEIGHT)
// 連線端點要追視覺方塊,不是 placement.height(展開時的全高)
const COLLAPSED_VISIBLE_H = 42

// refX=10 → 箭頭三角形整段在端點之前,端點本身就是箭尖
// 所以線可以直接收到卡片邊上,不需要再外推
const ARROW_INSET = 0

function visibleH(p: CardPlacement) {
  return p.collapsed ? COLLAPSED_VISIBLE_H : p.height
}

// 端點固定鎖在卡片的 N/S/E/W 四個正中點,看 from→to 相對位置決定挑哪一面
// |dx| > |dy| → 走左右(E/W);否則走上下(N/S)
// 再沿該方向外推 ARROW_INSET,讓箭頭三角形整個浮在卡外
function rectBoundary(p: CardPlacement, towardX: number, towardY: number) {
  const h = visibleH(p)
  const cx = p.x + p.width / 2
  const cy = p.y + h / 2
  const dx = towardX - cx
  const dy = towardY - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }

  if (Math.abs(dx) >= Math.abs(dy)) {
    // 左右
    if (dx >= 0) return { x: p.x + p.width + ARROW_INSET, y: cy } // E
    return { x: p.x - ARROW_INSET, y: cy } // W
  }
  // 上下
  if (dy >= 0) return { x: cx, y: p.y + h + ARROW_INSET } // S
  return { x: cx, y: p.y - ARROW_INSET } // N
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
  const linkIdsByCardId = useLinkStore((s) => s.linkIdsByCardId)
  const selectedLinkId = useLinkSelection((s) => s.selectedLinkId)
  // 聚焦模式:有卡片正在編輯時,跟它相連的線加亮、其餘變暗
  const editingId = useEditingStore((s) => s.editingCardId)
  const focusLinkIds = editingId ? linkIdsByCardId.get(editingId) ?? null : null

  // 拆三個 selector 避免每次回傳新 object 觸發無窮 re-render
  const draftFromId = useLinkDraft((s) => s.fromId)
  const draftToX = useLinkDraft((s) => s.toX)
  const draftToY = useLinkDraft((s) => s.toY)

  // 不訂閱 placements:cardStore 變動只透過 rAF 排程一次 tick++,把更新頻率
  // 鎖在 60Hz 並且讓 useMemo 重算一次,而不是每次 movePlacement 都跑一次
  // 完整的 React reconciliation
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let rafId: number | null = null
    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        setTick((t) => t + 1)
      })
    }
    const unsub = useCardStore.subscribe(schedule)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsub()
    }
  }, [])

  const visibleSet = useMemo(() => new Set(visibleCardIds), [visibleCardIds])

  const lines = useMemo(() => {
    const placements = useCardStore.getState().placements
    const out: { id: string; d: string }[] = []
    // 走「按卡的反向索引」union 視口內所有 link id,避免 forEach 全 links。
    // 用 Set 去重(同一條 link 兩端都可能在視口內,會被加兩次)
    const seenLinks = new Set<string>()
    visibleSet.forEach((cardId) => {
      const ids = linkIdsByCardId.get(cardId)
      if (!ids) return
      ids.forEach((linkId) => {
        if (seenLinks.has(linkId)) return
        seenLinks.add(linkId)
        const link = links.get(linkId)
        if (!link) return
        const from = placements.get(link.fromId)
        const to = placements.get(link.toId)
        if (!from || !to) return
        const fromCx = from.x + from.width / 2
        const fromCy = from.y + visibleH(from) / 2
        const toCx = to.x + to.width / 2
        const toCy = to.y + visibleH(to) / 2
        // 從來源卡邊緣朝目標中心,從目標卡邊緣朝來源中心
        const s = rectBoundary(from, toCx, toCy)
        const e = rectBoundary(to, fromCx, fromCy)
        out.push({ id: link.id, d: bezierPath(s.x, s.y, e.x, e.y) })
      })
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links, linkIdsByCardId, visibleSet, tick])

  const draftPath = useMemo(() => {
    if (!draftFromId) return null
    const placements = useCardStore.getState().placements
    const from = placements.get(draftFromId)
    if (!from) return null
    // 拖線時從來源卡邊緣朝游標位置出發
    const s = rectBoundary(from, draftToX, draftToY)
    return bezierPath(s.x, s.y, draftToX, draftToY)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftFromId, draftToX, draftToY, tick])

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
          refX="10"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#1a1a1f" />
        </marker>
        <marker
          id="cardbox-arrow-active"
          viewBox="0 0 10 10"
          refX="10"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#1f8a5b" />
        </marker>
        <marker
          id="cardbox-arrow-draft"
          viewBox="0 0 10 10"
          refX="10"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#1f8a5b" />
        </marker>
      </defs>
      {lines.map((l) => {
        const selected = l.id === selectedLinkId
        // 聚焦模式:只加亮「編輯卡連出去」的線(fromId === 編輯卡),
        // 別人連進來的不算;其餘線一律淡出
        const focused = (focusLinkIds?.has(l.id) ?? false) && links.get(l.id)?.fromId === editingId
        const dimLink = focusLinkIds != null && !focused
        const accent = selected || focused
        return (
          <g
            key={l.id}
            data-link={l.id}
            onClick={onLinkClick(l.id)}
            style={{ opacity: dimLink ? 0.12 : 1, transition: 'opacity 0.18s ease' }}
          >
            {/* 隱形粗線給點擊用,變大命中區避免細線難按。
                加寬要小心:這條會攔截「點空白處」,fakeData ?links=1 的註解
                有記這件事,別加到誇張 */}
            <path
              d={l.d}
              stroke="transparent"
              strokeWidth={20}
              fill="none"
              style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
            />
            {/* 視覺線 + 箭頭 */}
            <path
              d={l.d}
              stroke={accent ? '#1f8a5b' : '#1a1a1f'}
              strokeWidth={focused ? 2.6 : selected ? 2.5 : 1.6}
              fill="none"
              pointerEvents="none"
              markerEnd={accent ? 'url(#cardbox-arrow-active)' : 'url(#cardbox-arrow)'}
            />
          </g>
        )
      })}
      {draftPath && (
        <path
          d={draftPath}
          stroke="#1f8a5b"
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
