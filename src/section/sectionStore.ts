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

  // 拖框移動 = 框本身移 + 框內 placement 一起移
  // 為什麼放在這裡而不是 component 內呼叫兩個 store:
  // moveSection 是「邏輯原子操作」,封裝起來避免外部漏掉同步搬卡
  moveSection: (id: string, dx: number, dy: number) => void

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

  moveSection: (id, dx, dy) => {
    const s = get().sections.get(id)
    if (!s) return
    // 先抓「移動前」框內的卡片,免得框跟卡同時偏移後 cardsInSection 結果飄掉
    const placements = useCardStore.getState().placements
    const insideIds = cardsInSection(s, placements)
    set((st) => {
      const next = new Map(st.sections)
      next.set(id, { ...s, x: s.x + dx, y: s.y + dy })
      return { sections: next }
    })
    if (insideIds.length > 0) {
      useCardStore.getState().batchMove(insideIds, dx, dy)
    }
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
