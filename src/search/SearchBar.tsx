import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { searchFulltext } from './fulltext'

const MAX_RESULTS = 10
const RESULT_PREVIEW_LEN = 60

function previewMd(md: string): string {
  const flat = md.replace(/\s+/g, ' ').trim()
  return flat.length > RESULT_PREVIEW_LEN ? flat.slice(0, RESULT_PREVIEW_LEN) + '…' : flat
}

export function SearchBar() {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const cards = useCardStore((s) => s.cards)
  const placements = useCardStore((s) => s.placements)

  // 搜尋結果隨 query / cards 變動;cards 變動是因為 ms 索引同步後我們會看到新結果
  const hits = useMemo(() => searchFulltext(query, MAX_RESULTS), [query, cards])

  useEffect(() => {
    setActiveIdx(0)
  }, [query])

  // Cmd/Ctrl+K 聚焦搜尋框(就算右上有框,快捷鍵也方便)
  useEffect(() => {
    const onKey = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey as EventListener)
    return () => window.removeEventListener('keydown', onKey as EventListener)
  }, [])

  // 跳轉到卡片。preview = true 只移動視角,不進入編輯(↑↓ 比對用);
  // false = 進入編輯(Enter / 點擊用)
  const jumpToCard = (id: string, preview: boolean) => {
    const placement = placements.get(id)
    if (!placement) return
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    const z = useCameraStore.getState().zoom
    useCameraStore.getState().panToWorld(cx, cy, z < 0.8 ? 1 : undefined)
    if (!preview) {
      useEditingStore.getState().setEditing(id)
    }
  }

  const onChange = (e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('')
      inputRef.current?.blur()
      e.preventDefault()
      return
    }
    if (hits.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(activeIdx + 1, hits.length - 1)
      setActiveIdx(next)
      const hit = hits[next]
      if (hit) jumpToCard(hit.id, true)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = Math.max(activeIdx - 1, 0)
      setActiveIdx(next)
      const hit = hits[next]
      if (hit) jumpToCard(hit.id, true)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const hit = hits[activeIdx]
      if (hit) jumpToCard(hit.id, false)
    }
  }

  return (
    <div className="cardbox-searchbar">
      <input
        ref={inputRef}
        type="text"
        placeholder="搜尋卡片(Ctrl/Cmd+K)"
        value={query}
        onChange={onChange}
        onKeyDown={onKeyDown}
        spellCheck={false}
        autoComplete="off"
      />
      {query && hits.length > 0 && (
        <div className="cardbox-search-results">
          {hits.map((hit, i) => {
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
              </button>
            )
          })}
        </div>
      )}
      {query && hits.length === 0 && (
        <div className="cardbox-search-results">
          <div className="cardbox-search-empty">沒有結果</div>
        </div>
      )}
    </div>
  )
}
