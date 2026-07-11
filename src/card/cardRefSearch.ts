import { useCardStore } from '../store/cardStore'
import { searchFulltext } from '../search/fulltext'
import { previewLabel } from './previewLabel'

// `[[` 選單的卡片搜尋。空 query 時列最近編輯的卡。
// 從 CardRefMenu.tsx 拆出來:元件檔只留元件,fast refresh 才不會整頁 reload

export type CardRefHit = {
  id: string
  label: string
}

export function searchCardRef(query: string, limit = 8): CardRefHit[] {
  const cards = useCardStore.getState().cards
  if (!query) {
    // 空 query:列最近 updatedAt 的卡(8 張)
    return Array.from(cards.values())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map((c) => ({ id: c.id, label: previewLabel(c.md) }))
  }
  const hits = searchFulltext(query, limit)
  return hits.map((h) => {
    const md = cards.get(h.id)?.md
    return { id: h.id, label: previewLabel(md) }
  })
}
