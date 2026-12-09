import { useEffect, useMemo, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { searchFulltext } from './fulltext'
import { searchSemantic, startBackgroundEmbedding, useSemanticStatus } from './semantic'
import { groupResults, queryTerms, searchBody } from './searchGroups'
import type { GroupedResults } from './searchGroups'

const TITLE_LIMIT = 10
const BODY_LIMIT = 10
const SEMANTIC_LIMIT = 8
// 去重會吃掉前兩組已出現的卡,多要一些才補得滿 SEMANTIC_LIMIT
const SEMANTIC_FETCH = SEMANTIC_LIMIT + TITLE_LIMIT + BODY_LIMIT

export type SemanticPhase = 'off' | 'loading' | 'indexing' | 'searching' | 'error' | 'ready'

export type SearchGroupsState = {
  results: GroupedResults
  // 命中 token(含 MiniSearch 模糊比對到的字),給 <mark> 用
  terms: string[]
  semanticPhase: SemanticPhase
}

// 三組結果:標題(MiniSearch,同步)、內文(線性掃,同步)、意思接近(語意,async + debounce)
export function useSearchGroups(query: string): SearchGroupsState {
  const cards = useCardStore((s) => s.cards)
  const sema = useSemanticStatus()
  const q = query.trim()

  const titleHits = useMemo(
    () => searchFulltext(q, TITLE_LIMIT),
    // searchFulltext 讀的是外部 MiniSearch 索引,靠 cards 變動觸發重算才不會給舊結果
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cards 是外部索引的重算訊號
    [q, cards],
  )
  const bodyIds = useMemo(() => searchBody(cards.values(), q, BODY_LIMIT), [cards, q])

  // 用過語意搜尋的人(已有 embedding 快取)模型多半已在瀏覽器快取裡,打字就自動接上;
  // 從沒用過的人不自動下載 110MB,等他按「開啟語意搜尋」
  const semanticWanted = sema.embeddedCount > 0 || sema.modelReady || sema.modelLoading
  useEffect(() => {
    if (q && semanticWanted) startBackgroundEmbedding()
  }, [q, semanticWanted])

  const [semanticHits, setSemanticHits] = useState<{ id: string; score: number }[]>([])
  const [semanticLoading, setSemanticLoading] = useState(false)

  // 搜尋條件變化 → 同步調整 loading / 清空舊命中(render 期間調整,不走 effect)
  const searchKey = `${sema.embeddedCount} ${q}`
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey)
  if (prevSearchKey !== searchKey) {
    setPrevSearchKey(searchKey)
    if (q && sema.embeddedCount > 0) setSemanticLoading(true)
    // L11:query 清空時不能留著上一輪的舊命中騙人
    else setSemanticHits([])
  }

  // 語意:async,debounce 300ms 才送(每次都要 embed 一次 query)
  useEffect(() => {
    if (!q || sema.embeddedCount === 0) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const hits = await searchSemantic(q, SEMANTIC_FETCH)
        if (!cancelled) setSemanticHits(hits)
      } catch {
        // L11:embed 失敗(worker 掛掉)不能留著上一輪的舊命中騙人
        if (!cancelled) setSemanticHits([])
      } finally {
        if (!cancelled) setSemanticLoading(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q, sema.embeddedCount])

  const results = useMemo(
    () =>
      groupResults({
        titleIds: titleHits.map((h) => h.id).filter((id) => cards.has(id)),
        bodyIds,
        semantic: semanticHits.filter((h) => cards.has(h.id)),
        semanticLimit: SEMANTIC_LIMIT,
      }),
    [titleHits, bodyIds, semanticHits, cards],
  )

  const terms = useMemo(
    () => queryTerms(q, titleHits.flatMap((h) => h.terms)),
    [q, titleHits],
  )

  const semanticPhase: SemanticPhase = sema.modelError
    ? 'error'
    : sema.modelLoading
      ? 'loading'
      : sema.embeddedCount === 0
        ? semanticWanted
          ? 'indexing'
          : 'off'
        : semanticLoading
          ? 'searching'
          : sema.queueRemaining > 0
            ? 'indexing'
            : 'ready'

  return { results, terms, semanticPhase }
}
