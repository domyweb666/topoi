import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { useCardStore } from '../store/cardStore'
import { jumpToCard } from '../app/canvasNav'
import { readableMd } from '../card/markdown/readable'
import { previewLabel } from '../card/previewLabel'
import { searchFulltext } from './fulltext'
import { searchSemantic, startBackgroundEmbedding, useSemanticStatus } from './semantic'

const MAX_RESULTS = 10
const RESULT_PREVIEW_LEN = 60

type Mode = 'fulltext' | 'semantic'

function previewMd(md: string): string {
  const cards = useCardStore.getState().cards
  // 去掉行首的 markdown 記號(# 標題、- 子彈、> 引言),結果列才不會滿是符號。
  // `|$`:readableMd 會 trim,範本的空子彈變成行尾一個 `-`,後面已經沒有空白
  const flat = readableMd(md, (id) => previewLabel(cards.get(id)?.md))
    .replace(/^\s*(#{1,6}|[-*+]|>|\d+\.)(\s+|$)/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return flat.length > RESULT_PREVIEW_LEN ? flat.slice(0, RESULT_PREVIEW_LEN) + '…' : flat
}

export function SearchBar() {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [mode, setMode] = useState<Mode>('fulltext')
  const [semanticHits, setSemanticHits] = useState<{ id: string; score: number }[]>([])
  const [semanticLoading, setSemanticLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const cards = useCardStore((s) => s.cards)
  // placements 只在 jumpToCard(點擊 handler)用到,不訂閱 —
  // 訂閱的話拖卡每幀換 Map ref 都會 re-render 這個常駐元件
  const semaStatus = useSemanticStatus()

  // 全文模式:同步算
  const fulltextHits = useMemo(
    () => (mode === 'fulltext' ? searchFulltext(query, MAX_RESULTS) : []),
    // cards 沒直接出現在算式裡,但 searchFulltext 讀的是外部 MiniSearch 索引,
    // 靠 cards 變動觸發重算才不會給舊結果
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cards 是外部索引的重算訊號
    [query, cards, mode],
  )

  // 語意搜尋條件變化 → 同步調整 loading / 清空舊命中(render 期間調整,不走 effect)
  const searchKey = `${mode} ${semaStatus.embeddedCount} ${query}`
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey)
  if (prevSearchKey !== searchKey) {
    setPrevSearchKey(searchKey)
    if (mode === 'semantic') {
      if (query.trim()) setSemanticLoading(true)
      // L11:query 清空時不能留著上一輪的舊命中騙人
      else setSemanticHits([])
    }
  }

  // 語意模式:async,debounce 300ms 才送
  useEffect(() => {
    if (mode !== 'semantic') return
    if (!query.trim()) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const hits = await searchSemantic(query, MAX_RESULTS)
        if (!cancelled) setSemanticHits(hits)
      } catch {
        // L11:embed 失敗(worker 掛掉)不能留著上一輪的舊命中騙人,
        // 清空讓空結果分支的 modelError 訊息接手
        if (!cancelled) setSemanticHits([])
      } finally {
        if (!cancelled) setSemanticLoading(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, mode, semaStatus.embeddedCount])

  const hits = mode === 'fulltext' ? fulltextHits : semanticHits

  // query / mode 換了 → 選取列歸零(render 期間調整,不走 effect)
  const navKey = `${mode} ${query}`
  const [prevNavKey, setPrevNavKey] = useState(navKey)
  if (prevNavKey !== navKey) {
    setPrevNavKey(navKey)
    setActiveIdx(0)
  }

  // 第一次切到語意 → 啟動模型載入 + 背景 embedding
  useEffect(() => {
    if (mode === 'semantic') {
      startBackgroundEmbedding()
    }
  }, [mode])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // !altKey:AltGr(=Ctrl+Alt)組出的字元不當快捷鍵
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onChange = (e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('')
      inputRef.current?.blur()
      e.preventDefault()
      return
    }
    if (hits.length === 0) return
    // 上下鍵預覽:飛行縮短到 160ms,按得快也跟得上
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(activeIdx + 1, hits.length - 1)
      setActiveIdx(next)
      const hit = hits[next]
      if (hit) jumpToCard(hit.id, true, { duration: 160 })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = Math.max(activeIdx - 1, 0)
      setActiveIdx(next)
      const hit = hits[next]
      if (hit) jumpToCard(hit.id, true, { duration: 160 })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const hit = hits[activeIdx]
      if (hit) jumpToCard(hit.id, false)
    }
  }

  const semanticBadge = (() => {
    if (mode !== 'semantic') return null
    if (semaStatus.modelLoading) {
      const pct = semaStatus.modelDownloadPct
      return (
        <span className="badge loading">
          {pct === null ? '載入模型中…' : `下載模型 ${pct}%`}
        </span>
      )
    }
    if (semaStatus.modelError) return <span className="badge error">模型載入失敗</span>
    if (semaStatus.queueRemaining > 0) {
      return (
        <span className="badge progress">
          embedding {semaStatus.embeddedCount}/{semaStatus.embeddedCount + semaStatus.queueRemaining}
        </span>
      )
    }
    if (semaStatus.modelReady) return <span className="badge ready">語意就緒</span>
    return null
  })()

  return (
    <div className="cardbox-searchbar">
      <div className="cardbox-search-inputrow">
        <svg className="cardbox-search-glyph" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="7" cy="7" r="4.8" />
          <line x1="10.6" y1="10.6" x2="14" y2="14" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          aria-label="搜尋卡片"
          placeholder={mode === 'fulltext' ? '搜尋卡片' : '輸入一個概念,找意思相近的卡'}
          value={query}
          onChange={onChange}
          onKeyDown={onKeyDown}
          spellCheck={false}
          autoComplete="off"
        />
        {semanticBadge}
        {/* 全文 / 語意:放進輸入框右側的分段控制,不再另佔一行 */}
        <div className="cardbox-search-mode" role="group" aria-label="搜尋模式">
          <button
            type="button"
            className={mode === 'fulltext' ? 'is-active' : ''}
            aria-pressed={mode === 'fulltext'}
            onClick={() => setMode('fulltext')}
          >
            全文
          </button>
          <button
            type="button"
            className={mode === 'semantic' ? 'is-active' : ''}
            aria-pressed={mode === 'semantic'}
            data-coach="search.semantic"
            onClick={() => setMode('semantic')}
          >
            語意
          </button>
        </div>
        <kbd className="cardbox-search-kbd">Ctrl K</kbd>
      </div>
      {query && (
        <div className="cardbox-search-results">
          {mode === 'semantic' && semaStatus.modelError && hits.length === 0 ? (
            // L11:模型載入失敗以前落到「語意索引建立中,請稍候」永遠等不到,
            // 跟上方 badge 的「模型載入失敗」互相矛盾
            <div className="cardbox-search-empty">
              語意模型載入失敗:{semaStatus.modelError}(切到「全文」再切回「語意」可重試)
            </div>
          ) : mode === 'semantic' && semaStatus.modelLoading && hits.length === 0 ? (
            <div className="cardbox-search-empty">
              {semaStatus.modelDownloadPct === null
                ? '載入語意模型中…'
                : `首次需下載語意模型(約 110MB)· ${semaStatus.modelDownloadPct}%`}
            </div>
          ) : mode === 'semantic' && semanticLoading && hits.length === 0 ? (
            <div className="cardbox-search-empty">搜尋中…</div>
          ) : hits.length === 0 ? (
            <div className="cardbox-search-empty">
              {mode === 'semantic' && semaStatus.embeddedCount === 0
                ? '語意索引建立中,請稍候'
                : '沒有結果'}
            </div>
          ) : (
            hits.map((hit, i) => {
              const card = cards.get(hit.id)
              if (!card) return null
              return (
                <button
                  key={hit.id}
                  type="button"
                  className={`cardbox-search-result ${i === activeIdx ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIdx(i)}
                  onClick={() => {
                    jumpToCard(hit.id, false)
                    inputRef.current?.focus()
                  }}
                >
                  {card.luhmannId && <span className="luhmann">{card.luhmannId}</span>}
                  <span className="preview">{previewMd(card.md) || '(空白卡)'}</span>
                  {mode === 'semantic' && 'score' in hit && (
                    <span className="score">{(hit.score * 100).toFixed(0)}</span>
                  )}
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
