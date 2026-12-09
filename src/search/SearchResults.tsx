import { useEffect, useRef } from 'react'
import { useCardStore } from '../store/cardStore'
import { extractCardTags } from '../card/tags'
import { useSemanticStatus } from './semantic'
import type { SemanticPhase } from './useSearchGroups'
import { GROUP_LABEL, GROUP_ORDER, snippetAround, splitHighlight } from './searchGroups'
import type { GroupedResults, SearchItem } from './searchGroups'
import { cardBodyFlat, cardTitle, sectionLabelOf } from './searchCardText'

const SNIPPET_LEN = 56

export function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {splitHighlight(text, terms).map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : s.text))}
    </>
  )
}

// e5 的分數擠在 0.7–0.95 之間,直接印百分比看不出差別;拉開成一條長度 + 一句話
function closeness(score: number): { pct: number; label: string } {
  const pct = Math.round(Math.min(1, Math.max(0.08, (score - 0.72) / 0.2)) * 100)
  return { pct, label: score >= 0.86 ? '很接近' : score >= 0.8 ? '有點接近' : '沾到一點邊' }
}

function Row(props: {
  item: SearchItem
  idx: number
  active: boolean
  terms: readonly string[]
  onHover: (idx: number) => void
  onPick: (idx: number) => void
}) {
  const { item, idx, active, terms } = props
  const card = useCardStore((s) => s.cards.get(item.id))
  const ref = useRef<HTMLButtonElement>(null)
  // 上下鍵選到看不見的列時捲進來;只在變成 active 那一刻捲,滑鼠移過不會亂跳
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  if (!card) return null
  const body = cardBodyFlat(card.md)
  const snippet =
    item.group === 'body' ? snippetAround(body, terms, SNIPPET_LEN) : snippetAround(body, [], SNIPPET_LEN)
  const tags = extractCardTags(card).slice(0, 2)
  const section = sectionLabelOf(item.id)
  const near = item.score !== undefined ? closeness(item.score) : null
  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={active}
      className={`cardbox-search-row${active ? ' is-active' : ''}`}
      onMouseEnter={() => props.onHover(idx)}
      onClick={() => props.onPick(idx)}
    >
      <span className="cardbox-search-row-title">
        <span className="cardbox-search-row-t">
          <Highlighted text={cardTitle(card.md)} terms={item.group === 'semantic' ? [] : terms} />
        </span>
        {card.luhmannId && <span className="cardbox-search-stamp">{card.luhmannId}</span>}
      </span>
      {snippet && (
        <span className="cardbox-search-row-s">
          <Highlighted text={snippet} terms={item.group === 'body' ? terms : []} />
        </span>
      )}
      {(near || tags.length > 0 || section) && (
        <span className="cardbox-search-row-m">
          {near && (
            <>
              <span className="cardbox-search-near" aria-hidden="true">
                <span style={{ width: `${near.pct}%` }} />
              </span>
              <span>{near.label}</span>
            </>
          )}
          {!near && tags.map((t) => <span key={t} className="cardbox-search-tag">#{t}</span>)}
          {!near && section && <span>在「{section}」</span>}
        </span>
      )}
    </button>
  )
}

// 第三組沒有結果時,說清楚是「沒找到」還是「語意還沒準備好」
function SemanticNote({ phase, onEnable }: { phase: SemanticPhase; onEnable: () => void }) {
  const sema = useSemanticStatus()
  if (phase === 'off') {
    return (
      <div className="cardbox-search-note">
        還沒開啟語意搜尋。
        <button type="button" className="cardbox-search-linkbtn" onClick={onEnable}>
          開啟(第一次要下載約 110MB)
        </button>
      </div>
    )
  }
  if (phase === 'error') {
    return (
      <div className="cardbox-search-note">
        語意模型載入失敗:{sema.modelError}
        <button type="button" className="cardbox-search-linkbtn" onClick={onEnable}>
          重試
        </button>
      </div>
    )
  }
  if (phase === 'loading') {
    return (
      <div className="cardbox-search-note">
        {sema.modelDownloadPct === null ? '載入語意模型中…' : `下載語意模型 ${sema.modelDownloadPct}%`}
      </div>
    )
  }
  if (phase === 'indexing') {
    const total = sema.embeddedCount + sema.queueRemaining
    return (
      <div className="cardbox-search-note">
        語意索引建立中{total > 0 ? ` ${sema.embeddedCount}/${total}` : ''}
      </div>
    )
  }
  if (phase === 'searching') return <div className="cardbox-search-note">搜尋中…</div>
  return <div className="cardbox-search-note">沒有意思接近的卡</div>
}

export function SearchResults(props: {
  results: GroupedResults
  terms: readonly string[]
  activeIdx: number
  semanticPhase: SemanticPhase
  onHover: (idx: number) => void
  onPick: (idx: number) => void
  onEnableSemantic: () => void
}) {
  const { results, terms, activeIdx } = props
  const nothing = results.title.length === 0 && results.body.length === 0
  // 每組第一筆在 flat 清單裡的位置(activeIdx 用的是 flat 的索引)
  const starts = {
    title: 0,
    body: results.title.length,
    semantic: results.title.length + results.body.length,
  }
  return (
    <div className="cardbox-search-list" role="listbox" aria-label="搜尋結果">
      {nothing && <div className="cardbox-search-note is-lead">標題和內文都沒找到</div>}
      {GROUP_ORDER.map((g) => {
        const items = results[g]
        const start = starts[g]
        // 標題、內文兩組沒結果就整組收起來;語意組永遠留著,狀態要讓人看得到
        if (items.length === 0 && g !== 'semantic') return null
        return (
          <div key={g} className="cardbox-search-group" role="group" aria-label={GROUP_LABEL[g]}>
            <div className="cardbox-search-grp">
              <span>
                {GROUP_LABEL[g]}
                {items.length > 0 && <span className="cardbox-search-count">{items.length}</span>}
              </span>
              {g === 'semantic' && <span className="cardbox-search-grp-hint">用詞不同也會出現</span>}
            </div>
            {items.map((item, i) => (
              <Row
                key={item.id}
                item={item}
                idx={start + i}
                active={start + i === activeIdx}
                terms={terms}
                onHover={props.onHover}
                onPick={props.onPick}
              />
            ))}
            {g === 'semantic' && items.length === 0 && (
              <SemanticNote phase={props.semanticPhase} onEnable={props.onEnableSemantic} />
            )}
          </div>
        )
      })}
    </div>
  )
}
