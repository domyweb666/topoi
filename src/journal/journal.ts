import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useCameraStore } from '../store/cameraStore'
import { screenToWorld } from '../canvas/Viewport'

// 階段 6 chunk C2:Journal(每日筆記)
// 用 metadata.journal === 'YYYY-MM-DD' 標記一張卡是「今日 journal」,
// 不獨立 entity 是因為 journal 本質就是一張普通卡片,只是多帶一個日期 tag

const JOURNAL_W = 320
const JOURNAL_H = 200

// 用本機時區算今日日期(避免 UTC 偏移把時區邊緣的人歸錯日)
export function getTodayDateStr(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// 找 metadata.journal === today 的第一張(若有人手動建多張就拿最早建立的)
export function findTodayJournalCard(cards: Map<string, Card>): Card | null {
  const today = getTodayDateStr()
  let oldest: Card | null = null
  cards.forEach((c) => {
    if (c.metadata?.journal === today) {
      if (!oldest || c.createdAt < oldest.createdAt) oldest = c
    }
  })
  return oldest
}

// 確保今日 journal 卡存在。沒有就建一張,放在 camera 中央。回傳 cardId
export function ensureTodayJournal(): string {
  const cards = useCardStore.getState().cards
  const existing = findTodayJournalCard(cards)
  if (existing) {
    panToAndEdit(existing.id)
    return existing.id
  }
  const today = getTodayDateStr()
  const id = crypto.randomUUID()
  const now = Date.now()

  // camera 中央世界座標
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280
  const h = typeof window !== 'undefined' ? window.innerHeight : 720
  const center = screenToWorld(w / 2, h / 2, useCameraStore.getState())

  const card: Card = {
    id,
    md: `# ${today}\n\n`,
    metadata: { journal: today },
    createdAt: now,
    updatedAt: now,
  }
  const placement: CardPlacement = {
    cardId: id,
    x: center.x - JOURNAL_W / 2,
    y: center.y - JOURNAL_H / 2,
    width: JOURNAL_W,
    height: JOURNAL_H,
  }
  useCardStore.getState().addCard(card, placement)
  useEditingStore.getState().setEditing(id)
  return id
}

function panToAndEdit(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  const cx = p.x + p.width / 2
  const cy = p.y + p.height / 2
  useCameraStore.getState().panToWorld(cx, cy)
  useEditingStore.getState().setEditing(cardId)
}
