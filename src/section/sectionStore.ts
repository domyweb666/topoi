import { create } from 'zustand'
import { useCardStore } from '../store/cardStore'
import { cardsInSection } from './sectionGeometry'

// Section = 白板上的群組框(階段 6 chunk C1)
// 「屬於」是查詢時計算:placement 中心點落在 section 框內就算屬於它
// 卡片可同時屬於多個 section,sectionStore 只存框本身的位置與外觀
export type Section = {
  id: string
  label: string
  x: number
  y: number
  width: number
  height: number
  color: string
  createdAt: number
}

type SectionState = {
  sections: Map<string, Section>

  hydrate: (rows: Section[]) => void
  addSection: (s: Section) => void
  updateSection: (id: string, partial: Partial<Omit<Section, 'id' | 'createdAt'>>) => void
  removeSection: (id: string) => void

  // 純移動框本身,不動卡片。caller 負責決定誰要跟著移
  shiftSection: (id: string, dx: number, dy: number) => void

  // 開始拖曳時呼叫:回傳「當下框內」的卡片 id,caller 鎖住這份名單在整段拖曳期間用
  // 為什麼不在 shiftSection 每次 pointermove 重算:
  // 重算會把「拖曳中飄進框內」的卡片也黏走,使用者預期框碰到卡時不影響卡
  beginMoveSection: (id: string) => string[]

  // 8 向 resize:只改框本身,卡片是否在框內由幾何關係決定(不主動跟著移)
  resizeSection: (id: string, x: number, y: number, width: number, height: number) => void
}

export const useSectionStore = create<SectionState>((set, get) => ({
  sections: new Map(),

  hydrate: (rows) =>
    set({ sections: new Map(rows.map((s) => [s.id, s])) }),

  addSection: (s) =>
    set((st) => {
      const next = new Map(st.sections)
      next.set(s.id, s)
      return { sections: next }
    }),

  updateSection: (id, partial) =>
    set((st) => {
      const existing = st.sections.get(id)
      if (!existing) return st
      const next = new Map(st.sections)
      next.set(id, { ...existing, ...partial })
      return { sections: next }
    }),

  removeSection: (id) =>
    set((st) => {
      if (!st.sections.has(id)) return st
      const next = new Map(st.sections)
      next.delete(id)
      return { sections: next }
    }),

  shiftSection: (id, dx, dy) =>
    set((st) => {
      const s = st.sections.get(id)
      if (!s) return st
      const next = new Map(st.sections)
      next.set(id, { ...s, x: s.x + dx, y: s.y + dy })
      return { sections: next }
    }),

  beginMoveSection: (id) => {
    const s = get().sections.get(id)
    if (!s) return []
    return cardsInSection(s, useCardStore.getState().placements)
  },

  resizeSection: (id, x, y, width, height) =>
    set((st) => {
      const existing = st.sections.get(id)
      if (!existing) return st
      const next = new Map(st.sections)
      next.set(id, { ...existing, x, y, width, height })
      return { sections: next }
    }),
}))
