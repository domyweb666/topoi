import { useCallback, useMemo, useState, useEffect } from 'react'
import type { BaseRange, Descendant, NodeEntry, Range as SlateRange } from 'slate'
import { Text } from 'slate'
import { activeRangeAt, findMatches, rangeEquals } from './findMatches'

// F4 卡內 Find:封裝開關狀態、query、match 列表、active 索引、decorate fn。
// 從 CardEditor 抽出來,避免主檔再爆 400 行。
//
// decorate 設計:每次 render Slate 都會對每個 Text node 呼叫 decorate(entry),
// 我們在這裡只篩出該 text 的命中片段(從全表預先算好的 matches 過濾)。
//
// 為什麼把 matches 一次算好,不在 decorate 內 indexOf:
//   1. decorate 是 per-node 呼叫,沒法跨節點知道「這是第幾個 match」
//   2. 全表算只在 query / value 變動時跑一次,被 useMemo 包住
//   3. decorate 內只做篩選 + 比較,O(matches in this leaf)

export function useEditorFind(value: Descendant[]) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  // value 換新 reference 才重算(Slate onChange 時會換)
  const matches = useMemo<BaseRange[]>(() => {
    if (!open || !query) return []
    return findMatches(value, query)
  }, [open, query, value])

  // matches 變動時把 activeIndex 校正到範圍內;空陣列維持 0
  useEffect(() => {
    if (matches.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0)
      return
    }
    if (activeIndex >= matches.length) setActiveIndex(0)
  }, [matches, activeIndex])

  const activeRange = useMemo(
    () => activeRangeAt(matches, activeIndex),
    [matches, activeIndex],
  )

  const decorate = useCallback(
    (entry: NodeEntry): SlateRange[] => {
      const [node, path] = entry
      if (matches.length === 0) return []
      if (!Text.isText(node)) return []
      const out: SlateRange[] = []
      for (const m of matches) {
        // m.anchor.path 一定等於 m.focus.path(我們的 match 是單 leaf 內);
        // 只比第一個就行
        if (!pathEq(m.anchor.path, path)) continue
        const isActive = activeRange ? rangeEquals(m, activeRange) : false
        out.push({
          anchor: m.anchor,
          focus: m.focus,
          searchHit: true,
          searchActive: isActive,
        })
      }
      return out
    },
    [matches, activeRange],
  )

  const openFind = useCallback(() => setOpen(true), [])
  const closeFind = useCallback(() => {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }, [])
  const next = useCallback(() => {
    setActiveIndex((i) => (matches.length === 0 ? 0 : (i + 1) % matches.length))
  }, [matches.length])
  const prev = useCallback(() => {
    setActiveIndex((i) =>
      matches.length === 0 ? 0 : (i - 1 + matches.length) % matches.length,
    )
  }, [matches.length])

  // active 變動時把 DOM 標記 scroll into view(編輯器內的 scroll 容器)
  useEffect(() => {
    if (!open || matches.length === 0) return
    // 等下一個 frame DOM 更新後才找元素
    const handle = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[data-search-active="true"]')
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(handle)
  }, [activeIndex, matches.length, open])

  return {
    open,
    query,
    setQuery,
    matches,
    activeIndex,
    decorate,
    openFind,
    closeFind,
    next,
    prev,
  }
}

function pathEq(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
