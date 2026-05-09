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
  // 衍生快取:每張卡的「連線總數」(進+出)。在每次 mutation 時 O(L) 重算。
  // CardView 讀「自己這張卡的 count」決定重要度視覺
  countByCardId: Map<string, number>

  hydrate: (links: Link[]) => void
  addLink: (link: Link) => void
  removeLink: (id: string) => void
  // 移除涉及某張卡的所有 link(配合卡片刪除做級聯清理)
  removeLinksForCard: (cardId: string) => void
}

function recountAll(links: Map<string, Link>): Map<string, number> {
  const counts = new Map<string, number>()
  links.forEach((l) => {
    counts.set(l.fromId, (counts.get(l.fromId) ?? 0) + 1)
    counts.set(l.toId, (counts.get(l.toId) ?? 0) + 1)
  })
  return counts
}

export const useLinkStore = create<LinkState>((set) => ({
  links: new Map(),
  countByCardId: new Map(),

  hydrate: (links) => {
    const map = new Map(links.map((l) => [l.id, l] as const))
    set({ links: map, countByCardId: recountAll(map) })
  },

  addLink: (link) =>
    set((s) => {
      const next = new Map(s.links)
      next.set(link.id, link)
      return { links: next, countByCardId: recountAll(next) }
    }),

  removeLink: (id) =>
    set((s) => {
      if (!s.links.has(id)) return s
      const next = new Map(s.links)
      next.delete(id)
      return { links: next, countByCardId: recountAll(next) }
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
      return changed ? { links: next, countByCardId: recountAll(next) } : s
    }),
}))
