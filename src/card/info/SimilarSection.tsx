import { useMemo } from 'react'
import { useCardStore } from '../../store/cardStore'
import { useLinkStore, type Link } from '../../link/linkStore'
import { pushHistory } from '../../history/historyStore'
import { semanticNeighbors, startBackgroundEmbedding, useSemanticStatus } from '../../search/semantic'
import { InfoEmpty, InfoRow, InfoSection } from './InfoSection'
import { snippetOf, titleOf } from './infoText'

// 「意思相近,還沒連起來」(第 2 期):跨領域抽象連結的解方。
// 只列還沒連的:已經連起來的卡上面兩區看得到,再列一次是浪費版面。
// 每列一顆「連起來」,看到就能連,不用再拖線。

const LIMIT = 5
// 多抓一些再扣掉已連的,扣完才不會只剩一兩張
const FETCH = 20

// 跟拖線建立走同一條路(useLinkDraftGlobal):manual 線 + 進 history,Ctrl+Z 收得回來
function connectCards(fromId: string, toId: string): void {
  const link: Link = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    type: 'manual',
    createdAt: Date.now(),
  }
  useLinkStore.getState().addLink(link)
  pushHistory({ kind: 'addLink', link })
}

export function SimilarSection({ cardId, onOpen }: { cardId: string; onOpen: (id: string) => void }) {
  const embeddedCount = useSemanticStatus((s) => s.embeddedCount)
  const modelLoading = useSemanticStatus((s) => s.modelLoading)
  const modelError = useSemanticStatus((s) => s.modelError)
  const links = useLinkStore((s) => s.links)

  // 換卡、索引長大、連線變了才重算;打字存檔不會觸發(embedding 是背景慢慢補的)
  const { rows, hasVector } = useMemo(() => {
    if (embeddedCount === 0) return { rows: [], hasVector: false }
    const linked = new Set<string>()
    links.forEach((l) => {
      if (l.fromId === cardId) linked.add(l.toId)
      if (l.toId === cardId) linked.add(l.fromId)
    })
    const cards = useCardStore.getState().cards
    // 這張卡自己還沒算到時 semanticNeighbors 回空陣列,跟「相近的都連了」要分開講
    const hits = semanticNeighbors(cardId, FETCH)
    const picked = hits
      .filter((h) => !linked.has(h.id))
      .slice(0, LIMIT)
      .map((h) => {
        const md = cards.get(h.id)?.md ?? ''
        return { id: h.id, title: titleOf(md), sub: snippetOf(md) }
      })
    return { rows: picked, hasVector: hits.length > 0 }
  }, [cardId, embeddedCount, links])

  let body
  if (embeddedCount === 0) {
    body = modelError ? (
      <InfoEmpty>語意模型載入失敗,這一區先休息。到搜尋那邊重試看看。</InfoEmpty>
    ) : modelLoading ? (
      <InfoEmpty>正在這台電腦上準備語意模型,第一次要等一下…</InfoEmpty>
    ) : (
      <InfoEmpty>
        還沒算過每張卡的意思。
        <button type="button" className="cardbox-info-inline-btn" onClick={() => startBackgroundEmbedding()}>
          開始計算
        </button>
        <span className="cardbox-info-empty-note">在這台電腦上算,卡片內容不會送出去。</span>
      </InfoEmpty>
    )
  } else if (!hasVector) {
    body = <InfoEmpty>這張卡的意思還在排隊計算,稍後再看。</InfoEmpty>
  } else if (rows.length === 0) {
    body = <InfoEmpty>意思相近的卡都已經連起來了。</InfoEmpty>
  } else {
    body = rows.map((r) => (
      <InfoRow
        key={r.id}
        cardId={r.id}
        title={r.title}
        sub={r.sub}
        onOpen={onOpen}
        action={
          <button
            type="button"
            className="cardbox-info-connect"
            onClick={() => connectCards(cardId, r.id)}
            aria-label={`把這張連到「${r.title}」`}
          >
            連起來
          </button>
        }
      />
    ))
  }

  return (
    <InfoSection id="similar" heading="意思相近,還沒連起來" count="在這台電腦上算" tinted>
      {body}
    </InfoSection>
  )
}
