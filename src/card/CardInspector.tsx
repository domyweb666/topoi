import { useMemo } from 'react'
import { useCardStore } from '../store/cardStore'
import { useLinkStore, fromKindOf, toKindOf } from '../link/linkStore'
import { useUiStore } from '../store/uiStore'
import { semanticNeighbors, useSemanticStatus } from '../search/semantic'
import { firstLineTitle } from './firstLineTitle'
import { extractCardTags } from './tags'
import { ILLUSTRATIONS } from '../assets/illustrations'

// 放大編輯右側的資訊欄(2026-10-29)
//
// 為什麼放這裡:寫一張卡時最想知道的是「它跟誰連著、還有哪些卡在講類似的事」。
// 以前要另外開「卡片資訊」面板,而且一開就會退出編輯;現在邊寫邊看。
// 點任何一張 → 放大編輯直接換成那張(FullscreenCard 以 key=id remount 編輯器,不會串卡)。
//
// 標籤這裡只顯示不編輯:編輯器還活著時改 metadata,會被它稍後的 flush 蓋掉
// (CardInfoPanel 註解記過這個坑)。要改標籤在卡片內打 #標籤 即可。

type Row = { id: string; title: string }

function titleOf(md: string | undefined): string {
  return (md && firstLineTitle(md).trim()) || '(空白卡片)'
}

function uniqueRows(rows: Row[]): Row[] {
  const seen = new Set<string>()
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
}

export function CardInspector({ cardId }: { cardId: string }) {
  const cards = useCardStore((s) => s.cards)
  const links = useLinkStore((s) => s.links)
  const embeddedCount = useSemanticStatus((s) => s.embeddedCount)
  const card = cards.get(cardId)

  const { incoming, outgoing } = useMemo(() => {
    const inc: Row[] = []
    const out: Row[] = []
    links.forEach((l) => {
      if (l.toId === cardId && fromKindOf(l) === 'card' && cards.has(l.fromId)) {
        inc.push({ id: l.fromId, title: titleOf(cards.get(l.fromId)?.md) })
      }
      if (l.fromId === cardId && toKindOf(l) === 'card' && cards.has(l.toId)) {
        out.push({ id: l.toId, title: titleOf(cards.get(l.toId)?.md) })
      }
    })
    return { incoming: uniqueRows(inc), outgoing: uniqueRows(out) }
  }, [cardId, links, cards])

  // 只在換卡或索引長大時重算;打字存檔不會觸發(embedding 是背景慢慢補的)
  const similar = useMemo<Row[]>(() => {
    if (embeddedCount === 0) return []
    const all = useCardStore.getState().cards
    return semanticNeighbors(cardId, 5).map((h) => ({
      id: h.id,
      title: titleOf(all.get(h.id)?.md),
    }))
  }, [cardId, embeddedCount])

  const tags = card ? extractCardTags(card) : []
  const openCard = (id: string) => useUiStore.getState().setFullscreenCardId(id)

  return (
    <aside className="cardbox-inspector" aria-label="卡片資訊">
      {incoming.length === 0 && outgoing.length === 0 ? (
        // 一條連結都沒有時,兩個空清單合成一個有插圖的空狀態,不要連續兩行「還沒有」
        <section className="cardbox-inspector-section cardbox-empty-illus">
          <img src={ILLUSTRATIONS.emptyLinks} alt="" width={120} height={120} />
          <p className="cardbox-inspector-empty">
            這張卡還沒跟別張連起來。打 [[ 引用一張卡,或拖卡片工具列的連結鈕到另一張。
          </p>
        </section>
      ) : (
        <>
          <InspectorList
            heading="連到這張的卡"
            rows={incoming}
            empty="還沒有卡片連到這裡"
            onOpen={openCard}
          />
          <InspectorList
            heading="這張連出去的卡"
            rows={outgoing}
            empty="打 [[ 可以連到別張卡"
            onOpen={openCard}
          />
        </>
      )}
      <InspectorList
        heading="意思相近"
        rows={similar}
        empty={
          embeddedCount === 0
            ? '在搜尋列切到「語意」建立索引後,這裡會出現'
            : '這張卡還沒算好語意,稍後再看'
        }
        onOpen={openCard}
      />
      <section className="cardbox-inspector-section">
        <h3>標籤</h3>
        {tags.length === 0 ? (
          <p className="cardbox-inspector-empty">在卡片裡打 #標籤 就會出現在這裡</p>
        ) : (
          <div className="cardbox-inspector-tags">
            {tags.map((t) => (
              <span key={t} className="cardbox-inspector-tag">
                #{t}
              </span>
            ))}
          </div>
        )}
      </section>
    </aside>
  )
}

function InspectorList({
  heading,
  rows,
  empty,
  onOpen,
}: {
  heading: string
  rows: Row[]
  empty: string
  onOpen: (id: string) => void
}) {
  return (
    <section className="cardbox-inspector-section">
      <h3>
        {heading}
        {rows.length > 0 && <span className="cardbox-inspector-count">{rows.length}</span>}
      </h3>
      {rows.length === 0 ? (
        <p className="cardbox-inspector-empty">{empty}</p>
      ) : (
        <div className="cardbox-inspector-group">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              className="cardbox-inspector-row"
              onClick={() => onOpen(r.id)}
            >
              <span className="cardbox-inspector-title">{r.title}</span>
              <svg width="7" height="12" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M1 1l5 5-5 5" />
              </svg>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
