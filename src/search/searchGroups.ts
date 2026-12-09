// 搜尋面板的純邏輯:內文比對、三組去重、命中字切段、摘要擷取。
// 不 import store,給 SearchBar / SearchResults 用,也方便單元測試。

export type SearchGroupKey = 'title' | 'body' | 'semantic'

export const GROUP_ORDER: readonly SearchGroupKey[] = ['title', 'body', 'semantic']

export const GROUP_LABEL: Record<SearchGroupKey, string> = {
  title: '標題符合',
  body: '內文提到',
  semantic: '意思接近',
}

export type SearchItem = { id: string; group: SearchGroupKey; score?: number }

export type GroupedResults = {
  title: SearchItem[]
  body: SearchItem[]
  semantic: SearchItem[]
  // 三組照順序接起來,上下鍵與 activeIdx 都走這條
  flat: SearchItem[]
}

// 查詢字串拆成要比對的詞:空白分隔、轉小寫、去重。
// extra 是 MiniSearch 回報的命中 token(模糊 / 前綴比對到的字),一起拿來上底色
export function queryTerms(query: string, extra: readonly string[] = []): string[] {
  const seen = new Set<string>()
  for (const t of [...query.split(/\s+/), ...extra]) {
    const s = t.trim().toLowerCase()
    if (s) seen.add(s)
  }
  // 長的先比:「複利效應」和「複利」都在時,先吃長的才不會切成兩段
  return [...seen].sort((a, b) => b.length - a.length)
}

// 內文 = md 去掉標題行(# ~ ###)。標題已經由 MiniSearch 那組負責,
// 這裡再比一次會讓同一張卡因為標題命中又掉進「內文提到」
export function bodyOf(md: string): string {
  return md
    .split('\n')
    .filter((l) => !/^#{1,3}\s/.test(l.trim()))
    .join('\n')
}

// Card 物件 immutable,小寫內文記在 WeakMap:每打一個字都要掃全部卡,
// 不快取的話 10k 張卡每次都要重做 split + toLowerCase
const lowerBodyCache = new WeakMap<object, string>()
function lowerBody(card: { md: string }): string {
  let s = lowerBodyCache.get(card)
  if (s === undefined) {
    s = bodyOf(card.md).toLowerCase()
    lowerBodyCache.set(card, s)
  }
  return s
}

// 內文全部查詢詞都出現才算命中(多詞 = 縮小範圍,跟一般搜尋框的直覺一樣)。
// 線性掃:MiniSearch 索引刻意只收標題(DECISIONS 舊決策),內文另外掃比較單純;
// 10k 張 × 每張約 1KB 的 includes 在幾毫秒內
export function searchBody(
  cards: Iterable<{ id: string; md: string }>,
  query: string,
  limit: number,
): string[] {
  const terms = queryTerms(query)
  if (terms.length === 0) return []
  const out: string[] = []
  for (const c of cards) {
    const body = lowerBody(c)
    if (terms.every((t) => body.includes(t))) {
      out.push(c.id)
      if (out.length >= limit) break
    }
  }
  return out
}

// 三組依序去重:一張卡只出現在它最先符合的那組(標題 > 內文 > 語意)
export function groupResults(input: {
  titleIds: readonly string[]
  bodyIds: readonly string[]
  semantic: readonly { id: string; score: number }[]
  semanticLimit: number
}): GroupedResults {
  const seen = new Set<string>()
  const take = (ids: readonly string[], group: SearchGroupKey): SearchItem[] => {
    const out: SearchItem[] = []
    for (const id of ids) {
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ id, group })
    }
    return out
  }
  const title = take(input.titleIds, 'title')
  const body = take(input.bodyIds, 'body')
  const semantic: SearchItem[] = []
  for (const h of input.semantic) {
    if (semantic.length >= input.semanticLimit) break
    if (seen.has(h.id)) continue
    seen.add(h.id)
    semantic.push({ id: h.id, group: 'semantic', score: h.score })
  }
  return { title, body, semantic, flat: [...title, ...body, ...semantic] }
}

// Tab 切組:跳到下一個(dir=-1 上一個)有結果的組的第一筆。沒有別組可跳就回原位
export function nextGroupIndex(results: GroupedResults, activeIdx: number, dir: 1 | -1): number {
  const starts: number[] = []
  let offset = 0
  for (const g of GROUP_ORDER) {
    if (results[g].length > 0) starts.push(offset)
    offset += results[g].length
  }
  if (starts.length === 0) return activeIdx
  // 目前所在組的起點 = 小於等於 activeIdx 的最後一個起點
  let cur = 0
  starts.forEach((s, i) => {
    if (s <= activeIdx) cur = i
  })
  const next = (cur + dir + starts.length) % starts.length
  return starts[next]
}

export type Segment = { text: string; hit: boolean }

// 把文字切成「命中 / 沒命中」段,給 <mark> 用。不分大小寫
export function splitHighlight(text: string, terms: readonly string[]): Segment[] {
  if (!text) return []
  const usable = terms.filter((t) => t.length > 0)
  if (usable.length === 0) return [{ text, hit: false }]
  const lower = text.toLowerCase()
  const segs: Segment[] = []
  let plainStart = 0
  let i = 0
  while (i < text.length) {
    const t = usable.find((term) => lower.startsWith(term, i))
    if (!t) {
      i++
      continue
    }
    if (i > plainStart) segs.push({ text: text.slice(plainStart, i), hit: false })
    segs.push({ text: text.slice(i, i + t.length), hit: true })
    i += t.length
    plainStart = i
  }
  if (plainStart < text.length) segs.push({ text: text.slice(plainStart), hit: false })
  return segs
}

// 摘要:有命中就取命中字前後一段,讓人看到「它在這張卡哪裡提到」;沒命中取開頭
export function snippetAround(text: string, terms: readonly string[], maxLen: number): string {
  const lower = text.toLowerCase()
  let at = -1
  for (const t of terms) {
    const p = lower.indexOf(t)
    if (p >= 0 && (at < 0 || p < at)) at = p
  }
  if (at < 0 || text.length <= maxLen) {
    return text.length > maxLen ? text.slice(0, maxLen) + '…' : text
  }
  // 命中字前留四分之一長度的上下文
  const start = Math.max(0, at - Math.floor(maxLen / 4))
  const end = Math.min(text.length, start + maxLen)
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}
