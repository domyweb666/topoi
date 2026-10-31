import { useCardStore } from '../store/cardStore'
import { useSelectionStore } from '../store/selectionStore'
import { pushHistory } from '../history/historyStore'

// 方向鍵微移選取的卡(2026-11-01,docs/feel-audit-2026-10-31.md D3)。
// 一下 1 世界 px;Shift 一下 22 px,跟 DotGridLayer 的 DOT_STEP 同一個數,按幾下就剛好對到點陣。
// 400ms 內連按合併成一筆 movePlacements,不然 Ctrl+Z 要按 30 下。
export const NUDGE_STEP = 1
export const NUDGE_BIG_STEP = 22
const COALESCE_MS = 400

type Pending = {
  ids: string[]
  start: Map<string, { x: number; y: number }>
  timer: number
}
let pending: Pending | null = null

function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const s = new Set(a)
  return b.every((id) => s.has(id))
}

export function nudgeSelection(dx: number, dy: number): void {
  const ids = Array.from(useSelectionStore.getState().selectedIds)
  if (ids.length === 0 || (dx === 0 && dy === 0)) return
  if (pending && !sameIds(pending.ids, ids)) flushNudgeHistory()
  if (!pending) {
    const placements = useCardStore.getState().placements
    const start = new Map<string, { x: number; y: number }>()
    for (const id of ids) {
      const p = placements.get(id)
      if (p) start.set(id, { x: p.x, y: p.y })
    }
    pending = { ids, start, timer: 0 }
  }
  useCardStore.getState().batchMove(ids, dx, dy)
  window.clearTimeout(pending.timer)
  pending.timer = window.setTimeout(flushNudgeHistory, COALESCE_MS)
}

// 把累積的微移收成一筆 history。滑鼠開始拖卡時也會呼叫,免得微移那筆晚於拖曳那筆入棧
export function flushNudgeHistory(): void {
  if (!pending) return
  const { start, timer } = pending
  window.clearTimeout(timer)
  pending = null
  const placements = useCardStore.getState().placements
  const cards: { id: string; fromX: number; fromY: number; toX: number; toY: number }[] = []
  start.forEach((from, id) => {
    const p = placements.get(id)
    if (!p || (p.x === from.x && p.y === from.y)) return
    cards.push({ id, fromX: from.x, fromY: from.y, toX: p.x, toY: p.y })
  })
  if (cards.length > 0) pushHistory({ kind: 'movePlacements', cards })
}
