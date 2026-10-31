import { memo, useEffect, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkDraft } from './linkDraft'
import { useLinkSelection } from './linkSelection'
import { useLinkContextMenu } from './linkContextMenuStore'
import { useLinkStore } from './linkStore'
import { fromKindOf, toKindOf } from './linkStore'
import type { LinkEndKind } from './linkStore'

// 摺疊時實際 DOM 高度(對齊 CardView 的 COLLAPSED_HEIGHT)
// 連線端點要追視覺方塊,不是 placement.height(展開時的全高)
const COLLAPSED_VISIBLE_H = 42

// refX=10 → 箭頭三角形整段在端點之前,端點本身就是箭尖
// 所以線可以直接收到邊上,不需要再外推
const ARROW_INSET = 0

// 節點(卡片或 section)在白板上的視覺矩形。height 已折算摺疊高度。
type NodeBox = { x: number; y: number; width: number; height: number }

function visibleH(p: CardPlacement) {
  return p.collapsed ? COLLAPSED_VISIBLE_H : p.height
}

// 依端點 kind 解析出視覺矩形。找不到(節點已刪 / 尚未載入)回傳 null
function resolveNodeBox(
  id: string,
  kind: LinkEndKind,
  placements: Map<string, CardPlacement>,
  sections: Map<string, { x: number; y: number; width: number; height: number }>,
): NodeBox | null {
  if (kind === 'section') {
    const s = sections.get(id)
    return s ? { x: s.x, y: s.y, width: s.width, height: s.height } : null
  }
  const p = placements.get(id)
  return p ? { x: p.x, y: p.y, width: p.width, height: visibleH(p) } : null
}

// 端點固定鎖在矩形的 N/S/E/W 四個正中點,看 from→to 相對位置決定挑哪一面
// |dx| > |dy| → 走左右(E/W);否則走上下(N/S)
function rectBoundary(box: NodeBox, towardX: number, towardY: number) {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const dx = towardX - cx
  const dy = towardY - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }

  if (Math.abs(dx) >= Math.abs(dy)) {
    // 左右
    if (dx >= 0) return { x: box.x + box.width + ARROW_INSET, y: cy } // E
    return { x: box.x - ARROW_INSET, y: cy } // W
  }
  // 上下
  if (dy >= 0) return { x: cx, y: box.y + box.height + ARROW_INSET } // S
  return { x: cx, y: box.y - ARROW_INSET } // N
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
  const linkIdsByNodeId = useLinkStore((s) => s.linkIdsByNodeId)
  const selectedLinkId = useLinkSelection((s) => s.selectedLinkId)
  // 聚焦模式:有卡片正在編輯時,跟它相連的線加亮、其餘變暗
  const editingId = useEditingStore((s) => s.editingCardId)
  const focusLinkIds = editingId ? linkIdsByNodeId.get(editingId) ?? null : null

  // 拆四個 selector 避免每次回傳新 object 觸發無窮 re-render
  const draftFromId = useLinkDraft((s) => s.fromId)
  const draftFromKind = useLinkDraft((s) => s.fromKind)
  const draftToX = useLinkDraft((s) => s.toX)
  const draftToY = useLinkDraft((s) => s.toY)

  // 不訂閱 placements/sections:兩個 store 變動都只透過 rAF 排程一次 tick++,把
  // 更新頻率鎖在 60Hz 並且讓 useMemo 重算一次,而不是每次 mutation 都跑一次
  // 完整的 React reconciliation。section 拖曳(尤其空框)只動 sectionStore,
  // 所以兩個 store 都要訂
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
    const unsubCards = useCardStore.subscribe(schedule)
    const unsubSections = useSectionStore.subscribe(schedule)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsubCards()
      unsubSections()
    }
  }, [])

  const visibleSet = useMemo(() => new Set(visibleCardIds), [visibleCardIds])

  const lines = useMemo(() => {
    const placements = useCardStore.getState().placements
    const sections = useSectionStore.getState().sections
    const out: { id: string; d: string }[] = []
    // 走「按節點的反向索引」union 視口內所有 link id,避免 forEach 全 links。
    // 種子集合 = 視口內卡片 ∪ 全部 section(section 數量少,全掃成本可忽略,
    // 且 section 可能很大、任一端可見都該畫線)。用 Set 去重
    const seenLinks = new Set<string>()
    const visit = (nodeId: string) => {
      const ids = linkIdsByNodeId.get(nodeId)
      if (!ids) return
      ids.forEach((linkId) => {
        if (seenLinks.has(linkId)) return
        seenLinks.add(linkId)
        const link = links.get(linkId)
        if (!link) return
        const from = resolveNodeBox(link.fromId, fromKindOf(link), placements, sections)
        const to = resolveNodeBox(link.toId, toKindOf(link), placements, sections)
        if (!from || !to) return
        const fromCx = from.x + from.width / 2
        const fromCy = from.y + from.height / 2
        const toCx = to.x + to.width / 2
        const toCy = to.y + to.height / 2
        // 從來源邊緣朝目標中心,從目標邊緣朝來源中心
        const s = rectBoundary(from, toCx, toCy)
        const e = rectBoundary(to, fromCx, fromCy)
        out.push({ id: link.id, d: bezierPath(s.x, s.y, e.x, e.y) })
      })
    }
    visibleSet.forEach(visit)
    sections.forEach((s) => visit(s.id))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links, linkIdsByNodeId, visibleSet, tick])

  const draftPath = useMemo(() => {
    if (!draftFromId) return null
    const placements = useCardStore.getState().placements
    const sections = useSectionStore.getState().sections
    const from = resolveNodeBox(draftFromId, draftFromKind, placements, sections)
    if (!from) return null
    // 拖線時從來源邊緣朝游標位置出發
    const s = rectBoundary(from, draftToX, draftToY)
    return bezierPath(s.x, s.y, draftToX, draftToY)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftFromId, draftFromKind, draftToX, draftToY, tick])

  const onLinkClick = (id: string) => (e: ReactMouseEvent<SVGElement>) => {
    e.stopPropagation()
    useLinkSelection.getState().select(id)
  }
  // 右鍵:選起來並開連線選單(刪除 / 反轉 / 選兩端),2026-11-01 D6
  const onLinkContextMenu = (id: string) => (e: ReactMouseEvent<SVGElement>) => {
    e.preventDefault()
    e.stopPropagation()
    useLinkSelection.getState().select(id)
    useLinkContextMenu.getState().show(id, e.clientX, e.clientY)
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
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#8e8e93" />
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
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b5a71" />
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
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b5a71" />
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
            onContextMenu={onLinkContextMenu(l.id)}
            style={{ opacity: dimLink ? 0.12 : 1, transition: 'opacity 0.18s ease' }}
          >
            {/* 隱形粗線給點擊用,變大命中區避免細線難按。
                non-scaling-stroke = 螢幕定寬 12px:舊的 20 是世界座標,遠景縮到
                幾 px 點不到線、近景又偏寬會攔截「點空白處」(fakeData ?links=1 的
                註解記過這件事)。螢幕定寬兩頭都解,且不用訂閱 zoom 重繪 */}
            <path
              d={l.d}
              stroke="transparent"
              strokeWidth={12}
              vectorEffect="non-scaling-stroke"
              fill="none"
              style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
            />
            {/* 視覺線 + 箭頭 */}
            <path
              d={l.d}
              stroke={accent ? '#8b5a71' : '#8e8e93'}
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
          stroke="#8b5a71"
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
