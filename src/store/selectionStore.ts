import { create } from 'zustand'

// 多選狀態(暫態,不持久化)。獨立於 link selection / editing
type SelectionState = {
  selectedIds: Set<string>
  toggle: (id: string) => void
  set: (ids: Iterable<string>) => void
  clear: () => void
}

export const useSelectionStore = create<SelectionState>((set) => ({
  selectedIds: new Set(),

  toggle: (id) =>
    set((s) => {
      const next = new Set(s.selectedIds)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { selectedIds: next }
    }),

  set: (ids) => set({ selectedIds: new Set(ids) }),

  clear: () => set((s) => (s.selectedIds.size === 0 ? s : { selectedIds: new Set() })),
}))
