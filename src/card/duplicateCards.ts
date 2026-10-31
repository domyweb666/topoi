import { useCardStore, type Card, type CardMetadata, type CardPlacement } from '../store/cardStore'
import { pushHistory, syncWikilinks } from '../history/historyStore'
import { useNewCardFlash } from './newCardFlash'

// Ctrl+D 複製選取的卡(2026-11-01,docs/feel-audit-2026-10-31.md D4)。
// 複本往右下錯開 24px、新 id、內容與 metadata 照抄;AI 溯源欄位不抄(複本不是 AI 生的),
// 盧曼編號也不抄(那是唯一的)。一筆 addCards history,Ctrl+Z 整批消失。
const OFFSET = 24
const AI_KEYS = ['aiSummaryOf', 'aiSourceCardId', 'aiSourceCardIds', 'aiConvId', 'aiMsgId'] as const

export function duplicateCards(ids: readonly string[]): string[] {
  const store = useCardStore.getState()
  const now = Date.now()
  const entries: { card: Card; placement: CardPlacement }[] = []
  for (const id of ids) {
    const src = store.cards.get(id)
    const p = store.placements.get(id)
    if (!src || !p) continue
    const metadata: CardMetadata = { ...src.metadata }
    for (const k of AI_KEYS) delete metadata[k]
    const newId = crypto.randomUUID()
    entries.push({
      card: { id: newId, md: src.md, metadata, createdAt: now, updatedAt: now },
      placement: {
        cardId: newId,
        x: p.x + OFFSET,
        y: p.y + OFFSET,
        width: p.width,
        height: p.height,
        ...(p.collapsed ? { collapsed: true } : {}),
      },
    })
  }
  if (entries.length === 0) return []
  store.addCardsWithPlacements(entries)
  // 內文裡的 [[卡片]] 要長出連線,跟手打的一樣
  for (const e of entries) syncWikilinks(e.card.id, e.card.md)
  pushHistory({ kind: 'addCards', entries })
  const newIds = entries.map((e) => e.card.id)
  useNewCardFlash.getState().flash(newIds)
  return newIds
}
