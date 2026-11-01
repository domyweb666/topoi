import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useSelectionStore } from '../store/selectionStore'
import { jumpToCard, visibleCenterScreen, visibleRect } from '../app/canvasNav'
import { nearestInDirection, nearestToPoint, type NavBox, type NavDir } from './spatialNav'

// Ctrl + 方向鍵:選取與鍵盤焦點跳到那個方向最近的卡(2026-11-01,挑法見 spatialNav.ts)。
// 起點:鍵盤焦點所在的卡 → 選取中的卡(多選取最後選的)→ 都沒有就從可見白板中央最近的那張開始。
// 目標卡沒整張在畫面裡才動鏡頭(jumpToCard 置中,太遠的縮放拉回 100%),不然畫面一直跳很暈

// = CardView 的 COLLAPSED_HEIGHT:摺疊的卡畫面上只有一條,用它算才不會跳到「看起來在下面」的卡
const COLLAPSED_H = 42

function boxes(): NavBox[] {
  const out: NavBox[] = []
  useCardStore.getState().placements.forEach((p) =>
    out.push({ id: p.cardId, x: p.x, y: p.y, width: p.width, height: p.collapsed ? COLLAPSED_H : p.height }),
  )
  return out
}

function originId(): string | null {
  const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-card]')?.dataset.card
  if (focused && useCardStore.getState().placements.has(focused)) return focused
  let last: string | null = null
  for (const id of useSelectionStore.getState().selectedIds) last = id
  return last && useCardStore.getState().placements.has(last) ? last : null
}

function fullyVisible(b: NavBox): boolean {
  const { x, y, zoom } = useCameraStore.getState()
  const r = visibleRect()
  const left = b.x * zoom + x
  const top = b.y * zoom + y
  return (
    left >= r.left && top >= r.top && left + b.width * zoom <= r.left + r.width && top + b.height * zoom <= r.top + r.height
  )
}

function focusCard(id: string): void {
  const sel = `[data-card="${CSS.escape(id)}"]`
  const tryFocus = () => {
    const el = document.querySelector<HTMLElement>(sel)
    if (!el) return false
    el.focus({ preventScroll: true })
    return true
  }
  // 鏡頭飛過去之前那張卡可能還沒有 DOM(遠景只畫在 canvas 上),飛完再補一次
  if (!tryFocus()) window.setTimeout(tryFocus, 480)
}

// 回傳有沒有跳(呼叫端拿來決定要不要吞掉按鍵;白板上一張卡都沒有就讓它過)
export function jumpToNeighborCard(dir: NavDir): boolean {
  const all = boxes()
  if (all.length === 0) return false
  const from = originId()
  let target: string | null
  if (from) {
    const fromBox = all.find((b) => b.id === from)
    target = fromBox ? nearestInDirection(fromBox, all, dir) : null
  } else {
    const c = visibleCenterScreen()
    const { x, y, zoom } = useCameraStore.getState()
    target = nearestToPoint((c.x - x) / zoom, (c.y - y) / zoom, all)
  }
  // 那個方向沒有卡:停在原地,但按鍵照樣吞掉(不然會落到瀏覽器的預設行為)
  if (!target) return true
  useSelectionStore.getState().set([target])
  const box = all.find((b) => b.id === target)
  if (box && !fullyVisible(box)) jumpToCard(target, true)
  focusCard(target)
  return true
}
