import MiniSearch, { type SearchResult } from 'minisearch'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'

// 索引目標欄位:md 全文 + luhmannId(若有)
type Doc = {
  id: string
  md: string
  luhmannId: string
}

const ms = new MiniSearch<Doc>({
  fields: ['md', 'luhmannId'],
  storeFields: ['id'],
  // CJK 寬鬆切詞:用 unicode property 切,避免中文整篇被當成一個 token
  // 簡化版:任何非字母數字字元都當分隔符
  tokenize: (text) => text.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 0),
  searchOptions: {
    prefix: true,
    fuzzy: 0.2,
  },
})

function toDoc(c: Card): Doc {
  return { id: c.id, md: c.md, luhmannId: c.luhmannId ?? '' }
}

let lastSnapshot: Map<string, Card> | null = null

function syncFromStore(state: ReturnType<typeof useCardStore.getState>) {
  if (state.cards === lastSnapshot) return
  if (lastSnapshot === null) {
    // 初次:整批塞
    ms.removeAll()
    ms.addAll(Array.from(state.cards.values(), toDoc))
  } else {
    // diff:只動有變的
    state.cards.forEach((c, id) => {
      const prev = lastSnapshot!.get(id)
      if (!prev) {
        ms.add(toDoc(c))
      } else if (prev !== c) {
        ms.replace(toDoc(c))
      }
    })
    lastSnapshot.forEach((_, id) => {
      if (!state.cards.has(id)) ms.discard(id)
    })
  }
  lastSnapshot = state.cards
}

// 模組載入時就先 sync 一次當前狀態(可能是空,可能是 hydrate 後的)
syncFromStore(useCardStore.getState())
useCardStore.subscribe(syncFromStore)

export type FulltextHit = {
  id: string
  score: number
  // 來自 MiniSearch 的命中 token,可拿來做 highlight
  terms: string[]
  match: SearchResult['match']
}

export function searchFulltext(query: string, limit = 10): FulltextHit[] {
  const q = query.trim()
  if (!q) return []
  return ms
    .search(q)
    .slice(0, limit)
    .map((r) => ({ id: r.id, score: r.score, terms: r.terms, match: r.match }))
}
