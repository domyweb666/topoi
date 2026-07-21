import { create } from 'zustand'

// 連結的端點可以是卡片,也可以是 section(白板群組框)。
// 省略 kind 一律當 'card' — 既有資料與 wikilink 全部不帶 kind,自然向後相容。
export type LinkEndKind = 'card' | 'section'

// 節點(卡片或 section)之間的雙向連結。階段 3 只用 type='manual';
// 'sequence' 留給盧曼編號自動串接,'semantic' 留給階段 4 語意搜尋
// 'wikilink' 是 B5 的 [[id]] 內嵌引用(單向:from 包含 [[id]],to 是被引用)
export type Link = {
  id: string
  fromId: string
  toId: string
  // 端點型別。省略 = 'card'(向後相容既有資料與 wikilink,它們都是卡片端點)
  fromKind?: LinkEndKind
  toKind?: LinkEndKind
  type: 'manual' | 'sequence' | 'semantic' | 'wikilink'
  createdAt: number
}

// 端點 kind 讀取器:欄位省略時視為卡片
export function fromKindOf(l: Link): LinkEndKind {
  return l.fromKind ?? 'card'
}
export function toKindOf(l: Link): LinkEndKind {
  return l.toKind ?? 'card'
}

type LinkState = {
  links: Map<string, Link>
  // 衍生快取:每張卡的「連線總數」(進+出)。在每次 mutation 時 O(L) 重算。
  // CardView 讀「自己這張卡的 count」決定重要度視覺。
  // (section 端點的 id 也會被累加進來,但沒人讀 section 的 count,無害)
  countByCardId: Map<string, number>
  // 衍生快取:每張卡的「被連入次數」(其它節點 → 自己),用來顯示 backlink 徽章。
  // 不可在 CardView 裡 forEach 全掃 links — 視口內 200 張卡 × 每次打字
  // 都會把整個 links Map 掃一次,卡到爆。改用 O(1) 查表。
  inboundCountByCardId: Map<string, number>
  // 衍生快取:每個節點(卡片或 section)關聯的所有 link id(進+出 union)。
  // 卡片與 section 的 id 都是 UUID 不會撞,共用同一張表。
  // LinkRenderer 拿 visibleSet 走這張表就能 union 出視口內的 link,避免 forEach
  // 全 links。5000 條 link 時 forEach 約 3-5ms/frame,改成查表 < 0.3ms。
  linkIdsByNodeId: Map<string, Set<string>>

  hydrate: (links: Link[]) => void
  addLink: (link: Link) => void
  // 批次加回 link(removeCards undo 用):一次 set、一次索引重建,
  // 不逐條 addLink(N 條 = N 次 O(L) recomputeIndexes)
  addLinks: (links: readonly Link[]) => void
  removeLink: (id: string) => void
  // 移除涉及某張卡的所有 link(配合卡片刪除做級聯清理)
  removeLinksForCard: (cardId: string) => void
  // 批次版(H4):刪 N 張卡只重建一次索引,不是 N 次
  removeLinksForCards: (cardIds: readonly string[]) => void
  // 移除涉及某個 section 的所有 link(配合 section 刪除做級聯清理)
  removeLinksForSection: (sectionId: string) => void
  // B5:diff-replace 一張卡的所有 wikilink。內部新增 / 刪除避免抖動全部重建
  replaceWikilinks: (fromId: string, toIds: readonly string[]) => void
}

function recomputeIndexes(links: Map<string, Link>): {
  total: Map<string, number>
  inbound: Map<string, number>
  linkIdsByNodeId: Map<string, Set<string>>
} {
  const total = new Map<string, number>()
  const inbound = new Map<string, number>()
  const linkIdsByNodeId = new Map<string, Set<string>>()
  const push = (nodeId: string, linkId: string) => {
    let set = linkIdsByNodeId.get(nodeId)
    if (!set) {
      set = new Set()
      linkIdsByNodeId.set(nodeId, set)
    }
    set.add(linkId)
  }
  links.forEach((l) => {
    total.set(l.fromId, (total.get(l.fromId) ?? 0) + 1)
    total.set(l.toId, (total.get(l.toId) ?? 0) + 1)
    inbound.set(l.toId, (inbound.get(l.toId) ?? 0) + 1)
    push(l.fromId, l.id)
    push(l.toId, l.id)
  })
  return { total, inbound, linkIdsByNodeId }
}

function buildStateFromLinks(next: Map<string, Link>) {
  const idx = recomputeIndexes(next)
  return {
    links: next,
    countByCardId: idx.total,
    inboundCountByCardId: idx.inbound,
    linkIdsByNodeId: idx.linkIdsByNodeId,
  }
}

export const useLinkStore = create<LinkState>((set) => ({
  links: new Map(),
  countByCardId: new Map(),
  inboundCountByCardId: new Map(),
  linkIdsByNodeId: new Map(),

  hydrate: (links) => {
    const map = new Map(links.map((l) => [l.id, l] as const))
    set(buildStateFromLinks(map))
  },

  addLink: (link) =>
    set((s) => {
      const next = new Map(s.links)
      next.set(link.id, link)
      return buildStateFromLinks(next)
    }),

  addLinks: (links) =>
    set((s) => {
      if (links.length === 0) return s
      const next = new Map(s.links)
      for (const l of links) next.set(l.id, l)
      return buildStateFromLinks(next)
    }),

  removeLink: (id) =>
    set((s) => {
      if (!s.links.has(id)) return s
      const next = new Map(s.links)
      next.delete(id)
      return buildStateFromLinks(next)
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
      if (!changed) return s
      return buildStateFromLinks(next)
    }),

  removeLinksForCards: (cardIds) =>
    set((s) => {
      // 走 linkIdsByNodeId 索引:O(命中 link 數),不全掃 links
      const doomed = new Set<string>()
      for (const cardId of cardIds) {
        const ids = s.linkIdsByNodeId.get(cardId)
        if (ids) for (const id of ids) doomed.add(id)
      }
      if (doomed.size === 0) return s
      const next = new Map(s.links)
      for (const id of doomed) next.delete(id)
      return buildStateFromLinks(next)
    }),

  removeLinksForSection: (sectionId) =>
    set((s) => {
      // section 端點與卡片端點共用同一張 linkIdsByNodeId 索引
      const ids = s.linkIdsByNodeId.get(sectionId)
      if (!ids || ids.size === 0) return s
      const next = new Map(s.links)
      for (const id of ids) next.delete(id)
      return buildStateFromLinks(next)
    }),

  replaceWikilinks: (fromId, toIds) =>
    set((s) => {
      const want = new Set(toIds)
      const have = new Map<string, string>() // toId -> link id
      s.links.forEach((l, id) => {
        if (l.type === 'wikilink' && l.fromId === fromId) have.set(l.toId, id)
      })
      let changed = false
      const next = new Map(s.links)
      // 刪掉現有但不再被引用的
      have.forEach((id, toId) => {
        if (!want.has(toId)) {
          next.delete(id)
          changed = true
        }
      })
      // 新增缺少的(同一個 toId 不重複加)
      // id 用 crypto.randomUUID() 跟其他 link 風格一致;idempotency 由
      // 上方的 have map(以 toId 為 key)保證,不靠 deterministic id
      want.forEach((toId) => {
        if (!have.has(toId)) {
          const id = crypto.randomUUID()
          next.set(id, {
            id,
            fromId,
            toId,
            type: 'wikilink',
            createdAt: Date.now(),
          })
          changed = true
        }
      })
      if (!changed) return s
      return buildStateFromLinks(next)
    }),
}))

// 對外 helper(避免 caller 寫 useLinkStore.getState().replaceWikilinks)
export function replaceWikilinks(fromId: string, toIds: readonly string[]): void {
  useLinkStore.getState().replaceWikilinks(fromId, toIds)
}

// 撈出涉及某節點(卡片或 section)的所有 link 快照。
// section 刪除前先撈,連同 affectedLinks 推進 history,undo 才能整組恢復
export function linksForNode(nodeId: string): Link[] {
  const s = useLinkStore.getState()
  const ids = s.linkIdsByNodeId.get(nodeId)
  if (!ids) return []
  const out: Link[] = []
  for (const id of ids) {
    const l = s.links.get(id)
    if (l) out.push(l)
  }
  return out
}
