import { useMemo } from 'react'
import { useCardStore } from '../../store/cardStore'
import { useLinkStore, fromKindOf, toKindOf } from '../../link/linkStore'
import { InfoEmpty, InfoRow, InfoSection } from './InfoSection'
import { linkingLine, titleOf } from './infoText'

// 「被這些卡連到」「連出去」兩區。以前是兩個分頁,一次只看得到一邊;
// 排成同一欄之後,這張卡在網子裡的上下游一眼看完(第 2 期)。

type Row = { id: string; title: string; sub: string }

export function LinkSections({ cardId, onOpen }: { cardId: string; onOpen: (id: string) => void }) {
  const cards = useCardStore((s) => s.cards)
  const links = useLinkStore((s) => s.links)

  const { incoming, outgoing } = useMemo(() => {
    const inc = new Map<string, Row>()
    const out = new Map<string, Row>()
    links.forEach((l) => {
      // 端點是群組框的線不列:那不是一張卡,點了也飛不過去
      if (l.toId === cardId && fromKindOf(l) === 'card' && !inc.has(l.fromId)) {
        const src = cards.get(l.fromId)
        if (src) {
          const line = linkingLine(src.md, cardId)
          inc.set(l.fromId, {
            id: l.fromId,
            title: titleOf(src.md),
            sub: line ? `「${line}」這一段連過來` : '',
          })
        }
      }
      if (l.fromId === cardId && toKindOf(l) === 'card' && !out.has(l.toId)) {
        const dst = cards.get(l.toId)
        if (dst) out.set(l.toId, { id: l.toId, title: titleOf(dst.md), sub: '' })
      }
    })
    return { incoming: [...inc.values()], outgoing: [...out.values()] }
  }, [cardId, links, cards])

  return (
    <>
      <InfoSection id="backlinks" heading="被這些卡連到" count={incoming.length}>
        {incoming.length === 0 ? (
          <InfoEmpty>還沒有卡連到這張。在別張卡打 [[ 引用它,就會出現在這裡。</InfoEmpty>
        ) : (
          incoming.map((r) => <InfoRow key={r.id} cardId={r.id} title={r.title} sub={r.sub} onOpen={onOpen} />)
        )}
      </InfoSection>
      <InfoSection id="outgoing" heading="連出去" count={outgoing.length}>
        {outgoing.length === 0 ? (
          <InfoEmpty>這張還沒連到別張。打 [[ 引用一張卡,或按下面「連起來」。</InfoEmpty>
        ) : (
          outgoing.map((r) => <InfoRow key={r.id} cardId={r.id} title={r.title} onOpen={onOpen} />)
        )}
      </InfoSection>
    </>
  )
}
