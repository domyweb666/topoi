import { useEffect } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { pushHistory } from '../history/historyStore'
import { queryBounds } from '../store/spatialIndex'
import { screenToWorld } from './Viewport'

// 拖線的目標判定容差(螢幕 px):游標貼近卡邊這個距離內就算命中。
// 之前只認 elementFromPoint(要壓在卡上才算),差一點點就建線失敗,挫折感很高
const DROP_TOLERANCE_PX = 24

// 游標在(或貼近)哪張卡:先問 DOM(壓在卡上,最準),沒中再用空間索引
// 以容差擴框查最近的卡。回傳 null = 附近沒卡
function findDropTarget(e: PointerEvent, fromId: string, container: HTMLDivElement): string | null {
  const el = document.elementFromPoint(e.clientX, e.clientY)
  const cardEl = el instanceof HTMLElement ? el.closest('[data-card]') : null
  const direct = cardEl?.getAttribute('data-card') ?? null
  if (direct && direct !== fromId) return direct

  const rect = container.getBoundingClientRect()
  const cam = useCameraStore.getState()
  const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, cam)
  const pad = DROP_TOLERANCE_PX / cam.zoom
  const hits = queryBounds({
    minX: w.x - pad,
    minY: w.y - pad,
    maxX: w.x + pad,
    maxY: w.y + pad,
  }).filter((id) => id !== fromId)
  if (hits.length === 0) return null
  if (hits.length === 1) return hits[0]
  // 命中多張(卡片重疊或縫隙很小)→ 挑中心離游標最近的
  const placements = useCardStore.getState().placements
  let best: string | null = null
  let bestD = Infinity
  for (const id of hits) {
    const p = placements.get(id)
    if (!p) continue
    const d = Math.hypot(p.x + p.width / 2 - w.x, p.y + p.height / 2 - w.y)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

// 拖線中的全域 pointermove / pointerup
// 訂閱 fromId 變化作為 effect 的觸發訊號(只有「開始拖 / 結束拖」才會 re-bind)
export function useLinkDraftGlobal(container: HTMLDivElement | null) {
  const draftActive = useLinkDraft((s) => s.fromId !== null)
  useEffect(() => {
    if (!draftActive || !container) return
    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const w = screenToWorld(sx, sy, useCameraStore.getState())
      const draft = useLinkDraft.getState()
      draft.move(w.x, w.y)
      const fromId = draft.fromId
      if (fromId) draft.setHoverTarget(findDropTarget(e, fromId, container))
    }
    const onUp = (e: PointerEvent) => {
      const targetBeforeEnd = useLinkDraft.getState().hoverTargetId
      const fromId = useLinkDraft.getState().end()
      if (!fromId) return
      // 沒動過滑鼠直接放開時 hoverTargetId 還沒算過,補算一次
      const targetId = targetBeforeEnd ?? findDropTarget(e, fromId, container)
      if (targetId && targetId !== fromId) {
        // 同一對 from→to 已存在就不重複建(避免 hover handle 多按幾次堆成一堆同方向 link)
        const existing = Array.from(useLinkStore.getState().links.values()).some(
          (l) => l.fromId === fromId && l.toId === targetId,
        )
        if (!existing) {
          const link: Link = {
            id: crypto.randomUUID(),
            fromId,
            toId: targetId,
            type: 'manual',
            createdAt: Date.now(),
          }
          useLinkStore.getState().addLink(link)
          pushHistory({ kind: 'addLink', link })
        }
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [draftActive, container])
}
