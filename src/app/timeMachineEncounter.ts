import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { useSectionStore, type Section } from '../section/sectionStore'
import { extractCardTags } from '../card/tags'
import { readableMd } from '../card/markdown/readable'
import { titleOf } from '../card/info/infoText'
import { semanticNeighbors } from '../search/semantic'
import { daysSince } from './timeMachine'

// 偶遇卡上要寫的東西(2026-12-09 第 6 期)。全部從 store 當下拿,偶遇卡開著的時候卡片不會被改,
// 不用訂閱。TimeMachineSheet 只管排版與按鍵

export type EncounterDetails = {
  title: string
  luhmannId: string | undefined
  days: number
  excerpt: string
  tags: string[]
  sectionLabel: string | null
  inbound: number
}

const EXCERPT_MAX = 180

// 內文摘錄:去掉標題那一行與 markdown 記號,接成一段純文字。三行的截斷交給 CSS(line-clamp),
// 這裡只先砍到不會太長
export function excerptOf(md: string, titleById: (id: string) => string): string {
  const lines = readableMd(md, titleById)
    .split('\n')
    .map((l) =>
      l
        .replace(/^#+\s*/, '')
        .replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '')
        .replace(/^>\s*/, '')
        .replace(/[*_`~]+/g, '')
        .trim(),
    )
    .filter((l) => l.length > 0)
  const body = lines.slice(1).join(' ')
  return body.length > EXCERPT_MAX ? body.slice(0, EXCERPT_MAX) + '…' : body
}

// 卡片中心落在哪個群組(跟 sectionGeometry 同一條「中心點」規則)。疊在一起的群組取最小那個:
// 大框套小框時,小框才是這張卡實際被歸類的地方
export function sectionOfPlacement(p: CardPlacement, sections: ReadonlyMap<string, Section>): Section | null {
  const cx = p.x + p.width / 2
  const cy = p.y + p.height / 2
  let best: Section | null = null
  for (const s of sections.values()) {
    if (cx < s.x || cx > s.x + s.width || cy < s.y || cy > s.y + s.height) continue
    if (!best || s.width * s.height < best.width * best.height) best = s
  }
  return best
}

const titleById = (id: string): string => titleOf(useCardStore.getState().cards.get(id)?.md)

export function encounterDetails(card: Card, now = Date.now()): EncounterDetails {
  const p = useCardStore.getState().placements.get(card.id)
  const section = p ? sectionOfPlacement(p, useSectionStore.getState().sections) : null
  return {
    title: titleOf(card.md),
    luhmannId: card.luhmannId,
    days: daysSince(card.updatedAt, now),
    excerpt: excerptOf(card.md, titleById),
    tags: extractCardTags(card),
    sectionLabel: section ? section.label.trim() || '未命名' : null,
    inbound: useLinkStore.getState().inboundCountByCardId.get(card.id) ?? 0,
  }
}

// 建議列:意思最接近、還沒連起來的那一張。語意索引還沒算到這張卡時回 null,整列不出現
export function unlinkedNeighbor(
  cardId: string,
  links: ReadonlyMap<string, Link>,
): { id: string; title: string } | null {
  const linked = new Set<string>([cardId])
  links.forEach((l) => {
    if (l.fromId === cardId) linked.add(l.toId)
    if (l.toId === cardId) linked.add(l.fromId)
  })
  const cards = useCardStore.getState().cards
  const hit = semanticNeighbors(cardId, 20).find((h) => !linked.has(h.id) && cards.has(h.id))
  return hit ? { id: hit.id, title: titleById(hit.id) } : null
}
