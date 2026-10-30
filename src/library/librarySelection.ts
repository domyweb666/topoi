import { create } from 'zustand'

// 卡片庫的批量選取(2026-10-31 多米要求:刪除與拖到白板都要能一次處理多張)。
//
// 為什麼不共用白板的 selectionStore:白板選取的卡一定有 placement,
// MultiSelectToolbar 會拿 selectedIds 去算世界座標 bbox。庫裡的卡大多沒有
// placement,混進去會讓工具列算出 Infinity 的 bbox 浮在螢幕角落。
// 兩種選取的語意不同,就各自一份。
//
// anchorId 記最後一次「單獨點選」的 tile,Shift 點擊以它為起點框一段範圍。
type LibrarySelectionState = {
  selectedIds: Set<string>
  anchorId: string | null
  toggle: (id: string) => void
  set: (ids: Iterable<string>, anchorId?: string | null) => void
  clear: () => void
}

export const useLibrarySelection = create<LibrarySelectionState>((set) => ({
  selectedIds: new Set(),
  anchorId: null,

  toggle: (id) =>
    set((s) => {
      const next = new Set(s.selectedIds)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { selectedIds: next, anchorId: id }
    }),

  set: (ids, anchorId) =>
    set((s) => ({
      selectedIds: new Set(ids),
      anchorId: anchorId === undefined ? s.anchorId : anchorId,
    })),

  clear: () => set((s) => (s.selectedIds.size === 0 ? s : { selectedIds: new Set(), anchorId: null })),
}))

// Shift 點擊:在目前這份清單裡,把 anchor 到 target 之間整段加進選取。
// 用「清單順序」而不是建立時間 —— 使用者看到的是排好的格子,框的也是看到的那段。
export function rangeIds(list: readonly string[], anchorId: string, targetId: string): string[] {
  const a = list.indexOf(anchorId)
  const b = list.indexOf(targetId)
  if (a < 0 || b < 0) return [targetId]
  const [lo, hi] = a <= b ? [a, b] : [b, a]
  return list.slice(lo, hi + 1)
}
