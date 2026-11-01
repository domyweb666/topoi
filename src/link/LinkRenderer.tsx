import { memo, useEffect, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkDraft } from './linkDraft'
import { useLinkSelection } from './linkSelection'
import { useLinkContextMenu } from './linkContextMenuStore'
import { useLinkStore } from './linkStore'
import { fromKindOf, toKindOf } from './linkStore'
import { bezierD, bezierPath, linkCurve, rectBoundary, resolveNodeBox } from './linkGeometry'

interface Props {
  visibleCardIds: string[]
  // 整層是 DOM 層才掛 SVG 連線;找路層(zoom 低於 foveaIds 的門檻)由 CanvasLayer 用 canvas 畫同一批線
  // (2026-11-01 第 2 期):五千張卡拉到鳥瞰時幾千條 <g> 每幀重算再 reconcile,平移一幀 180ms。
  // 拉線中的草稿線不分層,永遠在這裡畫
  highTier: boolean
}

// 幾何(端點鎖哪一邊、貝茲控制點)在 linkGeometry.ts,跟 canvas 層共用一份

function LinkRendererImpl({ visibleCardIds, highTier }: Props) {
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
    const out: { id: string; d: string }[] = []
    // 找路層:連線歸 canvas,這裡一條都不掛
    if (!highTier) return out
    const placements = useCardStore.getState().placements
    const sections = useSectionStore.getState().sections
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
        out.push({ id: link.id, d: bezierD(linkCurve(from, to)) })
      })
    }
    visibleSet.forEach(visit)
    sections.forEach((s) => visit(s.id))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links, linkIdsByNodeId, visibleSet, highTier, tick])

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
          <path d="M 0 0 L 10 5 L 0 10 z" style={{ fill: 'var(--ap-text-3)' }} />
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
          <path d="M 0 0 L 10 5 L 0 10 z" style={{ fill: 'var(--cb-accent-text)' }} />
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
          <path d="M 0 0 L 10 5 L 0 10 z" style={{ fill: 'var(--cb-accent-text)' }} />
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
              style={{ stroke: accent ? 'var(--cb-accent-text)' : 'var(--ap-text-3)' }}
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
          style={{ stroke: 'var(--cb-accent-text)' }}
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
