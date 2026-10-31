import { useEffect } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import type { Link, LinkEndKind } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useSectionStore } from '../section/sectionStore'
import { isLinkPairAllowed } from '../link/linkRules'
import { pushHistory } from '../history/historyStore'
import { queryBounds } from '../store/spatialIndex'
import { screenToWorld } from './Viewport'

// 拖線的目標判定容差(螢幕 px):游標貼近卡邊這個距離內就算命中。
// 之前只認 elementFromPoint(要壓在卡上才算),差一點點就建線失敗,挫折感很高
const DROP_TOLERANCE_PX = 24

type DropTarget = { id: string; kind: LinkEndKind }

// 游標落在哪個 section 框內(含容差外擴)。sections 數量少,直接掃即可。
// 只收 isLinkPairAllowed 過的(排除自己 / 自己所在的 section / 巢狀互含)。
// 回傳最靠內層(面積最小)的 section,避免大框套小框時永遠命中外框;
// 內層被規則擋掉時自然退到外層(例:S2 內的卡拉進巢狀的 S1 → S1 合法可連)
function findSectionAtPoint(wx: number, wy: number, from: DropTarget, pad: number): string | null {
  const sections = useSectionStore.getState().sections
  let best: string | null = null
  let bestArea = Infinity
  sections.forEach((s) => {
    if (!isLinkPairAllowed(from, { id: s.id, kind: 'section' })) return
    if (wx < s.x - pad || wx > s.x + s.width + pad || wy < s.y - pad || wy > s.y + s.height + pad) return
    const area = s.width * s.height
    if (area < bestArea) {
      bestArea = area
      best = s.id
    }
  })
  return best
}

// 游標在(或貼近)哪個節點。判定順序:
// 1. 壓在卡上(elementFromPoint 最準,卡片視覺在 section 之上,優先)
// 2. 壓在 section 邊框 / label 上(elementFromPoint 命中 data-section)
// 3. 容差內最近的卡(near-miss,貼近卡邊也算)
// 4. 游標落在某 section 框內的空白處(interior)
// 每一步都要過 isLinkPairAllowed(卡片不可連自己所在的 section,見 linkRules.ts)
// 回傳 null = 附近沒有可連的節點
function findDropTarget(e: PointerEvent, from: DropTarget, container: HTMLDivElement): DropTarget | null {
  const el = document.elementFromPoint(e.clientX, e.clientY)
  const asEl = el instanceof HTMLElement ? el : null
  const allowed = (id: string, kind: LinkEndKind) => isLinkPairAllowed(from, { id, kind })

  // 1. 直接壓在卡上
  const directCard = asEl?.closest('[data-card]')?.getAttribute('data-card') ?? null
  if (directCard && allowed(directCard, 'card')) return { id: directCard, kind: 'card' }

  // 2. 直接壓在 section 邊框 / label 上
  const directSection = asEl?.closest('[data-section]')?.getAttribute('data-section') ?? null
  if (directSection && allowed(directSection, 'section')) return { id: directSection, kind: 'section' }

  const rect = container.getBoundingClientRect()
  const cam = useCameraStore.getState()
  const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, cam)
  const pad = DROP_TOLERANCE_PX / cam.zoom

  // 3. 容差內最近的卡
  const hits = queryBounds({
    minX: w.x - pad,
    minY: w.y - pad,
    maxX: w.x + pad,
    maxY: w.y + pad,
  }).filter((id) => allowed(id, 'card'))
  if (hits.length === 1) return { id: hits[0], kind: 'card' }
  if (hits.length > 1) {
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
    if (best) return { id: best, kind: 'card' }
  }

  // 4. 落在某個 section 框內的空白處
  const sectionId = findSectionAtPoint(w.x, w.y, from, pad)
  if (sectionId) return { id: sectionId, kind: 'section' }

  return null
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
      if (fromId) {
        const t = findDropTarget(e, { id: fromId, kind: draft.fromKind }, container)
        draft.setHoverTarget(t?.id ?? null, t?.kind ?? 'card')
      }
    }
    const onUp = (e: PointerEvent) => {
      const before = useLinkDraft.getState()
      const targetBeforeEnd: DropTarget | null = before.hoverTargetId
        ? { id: before.hoverTargetId, kind: before.hoverTargetKind }
        : null
      const from = useLinkDraft.getState().end()
      if (!from) return
      // 沒動過滑鼠直接放開時 hoverTargetId 還沒算過,補算一次
      const target = targetBeforeEnd ?? findDropTarget(e, from, container)
      // 問題集的「拉線作答」:放在卡片上就交給它(插 [[卡片]]),連線由 wikilink 同步長出來
      if (from.onDrop) {
        if (target && target.kind === 'card' && target.id !== from.id) from.onDrop(target.id)
        return
      }
      if (target && target.id !== from.id) {
        // 同一對 from→to 已存在就不重複建(避免 hover handle 多按幾次堆成一堆同方向 link)
        const existing = Array.from(useLinkStore.getState().links.values()).some(
          (l) => l.fromId === from.id && l.toId === target.id,
        )
        if (!existing) {
          const link: Link = {
            id: crypto.randomUUID(),
            fromId: from.id,
            toId: target.id,
            // 端點是卡片就不寫 kind(維持既有資料形狀),是 section 才標記
            ...(from.kind === 'section' ? { fromKind: 'section' as const } : {}),
            ...(target.kind === 'section' ? { toKind: 'section' as const } : {}),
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
