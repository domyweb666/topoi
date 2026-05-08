import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import { useLinkStore } from '../link/linkStore'
import { db } from './db'

const SAVE_DEBOUNCE_MS = 1000

let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastSavedCards: Map<string, Card> = new Map()
let lastSavedPlacements: Map<string, CardPlacement> = new Map()
let lastSavedLinks: Map<string, Link> = new Map()
let unsubCards: (() => void) | null = null
let unsubLinks: (() => void) | null = null

// 啟動防抖儲存。在 hydrate 完成後呼叫一次,把當下的兩個 store 狀態當作「已存」基準
// (避免剛從 Dexie 載入的資料又被原封不動寫回去)
export function startAutosave(): void {
  if (unsubCards || unsubLinks) return // 已啟動,避免重複訂閱
  const cardInit = useCardStore.getState()
  const linkInit = useLinkStore.getState()
  lastSavedCards = cardInit.cards
  lastSavedPlacements = cardInit.placements
  lastSavedLinks = linkInit.links
  unsubCards = useCardStore.subscribe(() => schedule())
  unsubLinks = useLinkStore.subscribe(() => schedule())
}

export function stopAutosave(): void {
  unsubCards?.()
  unsubLinks?.()
  unsubCards = null
  unsubLinks = null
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
  const cardState = useCardStore.getState()
  const linkState = useLinkStore.getState()

  const cardsToWrite: Card[] = []
  const placementsToWrite: CardPlacement[] = []
  const linksToWrite: Link[] = []
  const cardsToDelete: string[] = []
  const placementsToDelete: string[] = []
  const linksToDelete: string[] = []

  // 用 reference equality 找 dirty(只更新有改動的物件)
  cardState.cards.forEach((c, id) => {
    if (lastSavedCards.get(id) !== c) cardsToWrite.push(c)
  })
  lastSavedCards.forEach((_, id) => {
    if (!cardState.cards.has(id)) cardsToDelete.push(id)
  })
  cardState.placements.forEach((p, id) => {
    if (lastSavedPlacements.get(id) !== p) placementsToWrite.push(p)
  })
  lastSavedPlacements.forEach((_, id) => {
    if (!cardState.placements.has(id)) placementsToDelete.push(id)
  })
  linkState.links.forEach((l, id) => {
    if (lastSavedLinks.get(id) !== l) linksToWrite.push(l)
  })
  lastSavedLinks.forEach((_, id) => {
    if (!linkState.links.has(id)) linksToDelete.push(id)
  })

  if (
    cardsToWrite.length === 0 &&
    placementsToWrite.length === 0 &&
    linksToWrite.length === 0 &&
    cardsToDelete.length === 0 &&
    placementsToDelete.length === 0 &&
    linksToDelete.length === 0
  ) {
    return
  }

  try {
    await db.transaction('rw', db.cards, db.placements, db.links, async () => {
      if (cardsToWrite.length) await db.cards.bulkPut(cardsToWrite)
      if (placementsToWrite.length) await db.placements.bulkPut(placementsToWrite)
      if (linksToWrite.length) await db.links.bulkPut(linksToWrite)
      if (cardsToDelete.length) await db.cards.bulkDelete(cardsToDelete)
      if (placementsToDelete.length) await db.placements.bulkDelete(placementsToDelete)
      if (linksToDelete.length) await db.links.bulkDelete(linksToDelete)
    })
    lastSavedCards = cardState.cards
    lastSavedPlacements = cardState.placements
    lastSavedLinks = linkState.links
  } catch (err) {
    console.error('[autosave] flush 失敗', err)
  }
}
