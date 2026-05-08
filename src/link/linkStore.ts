import { create } from 'zustand'

// 卡片之間的雙向連結。階段 3 只用 type='manual';
// 'sequence' 留給盧曼編號自動串接,'semantic' 留給階段 4 語意搜尋
export type Link = {
  id: string
  fromId: string
  toId: string
  type: 'manual' | 'sequence' | 'semantic'
  createdAt: number
}

type LinkState = {
  links: Map<string, Link>
  hydrate: (links: Link[]) => void
  addLink: (link: Link) => void
  removeLink: (id: string) => void
  // 移除涉及某張卡的所有 link(配合卡片刪除做級聯清理)
  removeLinksForCard: (cardId: string) => void
}

export const useLinkStore = create<LinkState>((set) => ({
  links: new Map(),

  hydrate: (links) => set({ links: new Map(links.map((l) => [l.id, l])) }),

  addLink: (link) =>
    set((s) => {
      const next = new Map(s.links)
      next.set(link.id, link)
      return { links: next }
    }),

  removeLink: (id) =>
    set((s) => {
      if (!s.links.has(id)) return s
      const next = new Map(s.links)
      next.delete(id)
      return { links: next }
    }),

  removeLinksForCard: (cardId) =>
    set((s) => {
      let changed = false
      const next = new Map(s.links)
      s.links.forEach((l, id) => {
        if (l.fromId === cardId || l.toId === cardId) {
          next.delete(id)
          changed = true
        }
      })
      return changed ? { links: next } : s
    }),
}))
