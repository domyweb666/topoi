import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { db } from './db'

const SAVE_DEBOUNCE_MS = 1000

let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastSavedCards: Map<string, Card> = new Map()
let lastSavedPlacements: Map<string, CardPlacement> = new Map()
let unsubscribe: (() => void) | null = null

// 啟動防抖儲存。在 hydrate 完成後呼叫一次,把當下的 store 狀態當作「已存」基準
// (避免剛從 Dexie 載入的資料又被原封不動寫回去)
export function startAutosave(): void {
  if (unsubscribe) return // 已啟動,避免重複訂閱
  const initial = useCardStore.getState()
  lastSavedCards = initial.cards
  lastSavedPlacements = initial.placements
  unsubscribe = useCardStore.subscribe(() => schedule())
}

export function stopAutosave(): void {
  unsubscribe?.()
  unsubscribe = null
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

// 立刻 flush(離開頁面前用)
export async function flushNow(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  await flush()
}

function schedule(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, SAVE_DEBOUNCE_MS)
}

async function flush(): Promise<void> {
  saveTimer = null
  const state = useCardStore.getState()

  const cardsToWrite: Card[] = []
  const placementsToWrite: CardPlacement[] = []
  const cardsToDelete: string[] = []
  const placementsToDelete: string[] = []

  // 用 reference equality 找 dirty(只更新有改動的物件)
  state.cards.forEach((c, id) => {
    if (lastSavedCards.get(id) !== c) cardsToWrite.push(c)
  })
  lastSavedCards.forEach((_, id) => {
    if (!state.cards.has(id)) cardsToDelete.push(id)
  })
  state.placements.forEach((p, id) => {
    if (lastSavedPlacements.get(id) !== p) placementsToWrite.push(p)
  })
  lastSavedPlacements.forEach((_, id) => {
    if (!state.placements.has(id)) placementsToDelete.push(id)
  })

  if (
    cardsToWrite.length === 0 &&
    placementsToWrite.length === 0 &&
    cardsToDelete.length === 0 &&
    placementsToDelete.length === 0
  ) {
    return
  }

  try {
    await db.transaction('rw', db.cards, db.placements, async () => {
      if (cardsToWrite.length) await db.cards.bulkPut(cardsToWrite)
      if (placementsToWrite.length) await db.placements.bulkPut(placementsToWrite)
      if (cardsToDelete.length) await db.cards.bulkDelete(cardsToDelete)
      if (placementsToDelete.length) await db.placements.bulkDelete(placementsToDelete)
    })
    lastSavedCards = state.cards
    lastSavedPlacements = state.placements
  } catch (err) {
    // 記下不要吞掉,但也不該卡使用者
    console.error('[autosave] flush 失敗', err)
  }
}
