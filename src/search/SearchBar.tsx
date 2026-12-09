import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { jumpToCard } from '../app/canvasNav'
import { startBackgroundEmbedding, useSemanticStatus } from './semantic'
import { useSearchGroups } from './useSearchGroups'
import { nextGroupIndex } from './searchGroups'
import { SearchResults } from './SearchResults'
import { SearchPreview } from './SearchPreview'
import './search.css'

// 輸入框右側的語意狀態:還沒開 → 一顆「語意」鈕(聚光燈提示也指它);
// 開了 → 下載 / 建索引進度;就緒就不佔位子
function SemanticChip() {
  const s = useSemanticStatus()
  const off = !s.modelLoading && !s.modelReady && s.embeddedCount === 0
  if (s.modelError) return <span className="badge error">模型載入失敗</span>
  if (s.modelLoading) {
    const pct = s.modelDownloadPct
    return <span className="badge loading">{pct === null ? '載入模型中…' : `下載模型 ${pct}%`}</span>
  }
  if (s.queueRemaining > 0) {
    return (
      <span className="badge progress">
        語意索引 {s.embeddedCount}/{s.embeddedCount + s.queueRemaining}
      </span>
    )
  }
  if (!off) return null
  return (
    <div className="cardbox-search-mode">
      <button
        type="button"
        data-coach="search.semantic"
        title="開啟語意搜尋:用詞不同、意思相近的卡也找得到(第一次要下載約 110MB)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => startBackgroundEmbedding()}
      >
        語意
      </button>
    </div>
  )
}

export function SearchBar() {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  // 飛過去或點面板外面之後先收起面板(它蓋住白板中間,不收就看不到飛到的卡);
  // 查詢字留著,再點回輸入框或繼續打字就回來
  const [dismissed, setDismissed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { results, terms, semanticPhase } = useSearchGroups(query)
  const hits = results.flat
  const open = query.trim().length > 0 && !dismissed

  // query 換了 → 選取列歸零(render 期間調整,不走 effect)
  const [prevQuery, setPrevQuery] = useState(query)
  if (prevQuery !== query) {
    setPrevQuery(query)
    setActiveIdx(0)
    setDismissed(false)
  }
  // 結果變少(卡被刪、語意結果重算)時不能指到不存在的列
  const idx = Math.min(activeIdx, Math.max(0, hits.length - 1))
  const active = hits[idx]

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

  // 點面板與搜尋框以外的地方 = 回白板,面板收起來
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target
      if (t instanceof Element && t.closest('.cardbox-search-sheet, .cardbox-searchbar')) return
      setDismissed(true)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open])

  const onChange = (e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)

  const select = (next: number, fly: boolean) => {
    setActiveIdx(next)
    const hit = hits[next]
    // 上下鍵預覽:飛行縮短到 160ms,按得快也跟得上
    if (hit && fly) jumpToCard(hit.id, true, { duration: 160 })
  }

  const jumpActive = () => {
    if (!active) return
    jumpToCard(active.id, false)
    setDismissed(true)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('')
      inputRef.current?.blur()
      e.preventDefault()
      return
    }
    // 收起來時按上下鍵 = 想回到剛才的結果
    if (dismissed && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && query.trim()) {
      e.preventDefault()
      setDismissed(false)
      return
    }
    if (!open || hits.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      select(Math.min(idx + 1, hits.length - 1), true)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      select(Math.max(idx - 1, 0), true)
    } else if (e.key === 'Tab') {
      // 面板開著時 Tab 在組之間跳,焦點留在輸入框
      e.preventDefault()
      select(nextGroupIndex(results, idx, e.shiftKey ? -1 : 1), true)
    } else if (e.key === 'Enter') {
      // IME 選字的 Enter 不能當成「飛過去」
      if (e.nativeEvent.isComposing) return
      e.preventDefault()
      jumpActive()
    }
  }

  const refocus = () => inputRef.current?.focus()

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
          aria-expanded={open}
          placeholder="搜尋卡片"
          value={query}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onFocus={() => setDismissed(false)}
          spellCheck={false}
          autoComplete="off"
        />
        <SemanticChip />
        <kbd className="cardbox-search-kbd">Ctrl K</kbd>
      </div>
      {open &&
        // 面板比工具列上的搜尋膠囊寬得多,掛到 body 才不會被膠囊的寬度與
        // 工具列的 backdrop-filter(會變成 fixed 的定位基準)綁住
        createPortal(
          <section
            className="cardbox-search-sheet"
            role="dialog"
            aria-label="搜尋卡片"
            // 點面板不搶走輸入框焦點:鍵盤操作要能接著用,窄視窗的搜尋膠囊也不會收起來
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="cardbox-search-cols">
              <SearchResults
                results={results}
                terms={terms}
                activeIdx={idx}
                semanticPhase={semanticPhase}
                onHover={setActiveIdx}
                onPick={(i) => {
                  setActiveIdx(i)
                  const hit = hits[i]
                  if (hit) jumpToCard(hit.id, false)
                  setDismissed(true)
                }}
                onEnableSemantic={() => {
                  startBackgroundEmbedding()
                  refocus()
                }}
              />
              <SearchPreview cardId={active?.id ?? null} onJump={jumpActive} />
            </div>
            <div className="cardbox-search-foot" aria-hidden="true">
              <span><kbd>↑</kbd> <kbd>↓</kbd> 選擇</span>
              <span><kbd>Enter</kbd> 飛過去</span>
              <span><kbd>Tab</kbd> 切換組別</span>
              <span className="is-end"><kbd>Esc</kbd> 關閉</span>
            </div>
          </section>,
          document.body,
        )}
    </div>
  )
}
