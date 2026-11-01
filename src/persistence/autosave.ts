import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import { useLinkStore } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import { useSectionStore } from '../section/sectionStore'
import { getStorageAdapter } from './db'
import { appToast } from '../app/dialogStore'

const SAVE_DEBOUNCE_MS = 1000
// 寫檔失敗(磁碟滿、資料夾被同步軟體鎖住)後的重試間隔。lastSaved 基準沒推進,
// 重試會把同一批 dirty 再寫一次,直到成功為止
const RETRY_DELAY_MS = 5000

let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastSavedCards: Map<string, Card> = new Map()
let lastSavedPlacements: Map<string, CardPlacement> = new Map()
let lastSavedLinks: Map<string, Link> = new Map()
let lastSavedSections: Map<string, Section> = new Map()
let unsubCards: (() => void) | null = null
let unsubLinks: (() => void) | null = null
let unsubSections: (() => void) | null = null
// 失敗 toast 去重:重試每 5 秒一輪,連續失敗只彈一次,恢復時再告知(不然 error toast 轟炸)
let failureNotified = false

// 啟動防抖儲存。在 hydrate 完成後呼叫一次,把當下的 store 狀態當作「已存」基準
// (避免剛從 Dexie 載入的資料又被原封不動寫回去)
export function startAutosave(): void {
  if (unsubCards || unsubLinks || unsubSections) return // 已啟動,避免重複訂閱
  const cardInit = useCardStore.getState()
  const linkInit = useLinkStore.getState()
  const sectionInit = useSectionStore.getState()
  lastSavedCards = cardInit.cards
  lastSavedPlacements = cardInit.placements
  lastSavedLinks = linkInit.links
  lastSavedSections = sectionInit.sections
  unsubCards = useCardStore.subscribe(() => schedule())
  unsubLinks = useLinkStore.subscribe(() => schedule())
  unsubSections = useSectionStore.subscribe(() => schedule())
}

export function stopAutosave(): void {
  unsubCards?.()
  unsubLinks?.()
  unsubSections?.()
  unsubCards = null
  unsubLinks = null
  unsubSections = null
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
  const sectionState = useSectionStore.getState()

  const cardsToWrite: Card[] = []
  const placementsToWrite: CardPlacement[] = []
  const linksToWrite: Link[] = []
  const sectionsToWrite: Section[] = []
  const cardsToDelete: string[] = []
  const placementsToDelete: string[] = []
  const linksToDelete: string[] = []
  const sectionsToDelete: string[] = []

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
  sectionState.sections.forEach((s, id) => {
    if (lastSavedSections.get(id) !== s) sectionsToWrite.push(s)
  })
  lastSavedSections.forEach((_, id) => {
    if (!sectionState.sections.has(id)) sectionsToDelete.push(id)
  })

  if (
    cardsToWrite.length === 0 &&
    placementsToWrite.length === 0 &&
    linksToWrite.length === 0 &&
    sectionsToWrite.length === 0 &&
    cardsToDelete.length === 0 &&
    placementsToDelete.length === 0 &&
    linksToDelete.length === 0 &&
    sectionsToDelete.length === 0
  ) {
    return
  }

  try {
    // 透過 adapter 統一處理(web=Dexie / Tauri=fs);adapter 各自決定事務性語意
    const adapter = await getStorageAdapter()
    await adapter.saveCards(cardsToWrite, cardsToDelete)
    await adapter.savePlacements(placementsToWrite, placementsToDelete)
    await adapter.saveLinks(linksToWrite, linksToDelete)
    await adapter.saveSections(sectionsToWrite, sectionsToDelete)
    lastSavedCards = cardState.cards
    lastSavedPlacements = cardState.placements
    lastSavedLinks = linkState.links
    lastSavedSections = sectionState.sections
    if (failureNotified) {
      failureNotified = false
      appToast('儲存已恢復,資料已寫入磁碟', 'success')
    }
  } catch (err) {
    console.error('[autosave] flush 失敗', err)
    if (!failureNotified) {
      failureNotified = true
      appToast(
        `剛剛的修改還沒存進磁碟(${err instanceof Error ? err.message : String(err)}),` +
          `畫面上的內容都還在,${RETRY_DELAY_MS / 1000} 秒後會自動再存一次。`,
        'error',
      )
    }
    // flush 期間可能已有新變更排了 1s debounce(它會重寫同一批 dirty),沒有才排退避重試。
    // stopAutosave 的 clearTimeout 同樣蓋得到這顆 timer;flush 進行中被 stopAutosave
    // (unsubCards 已 null,如還原備份時)就不再排 —— 那時磁碟即將被還原內容接管
    if (!saveTimer && unsubCards) saveTimer = setTimeout(flush, RETRY_DELAY_MS)
  }
}
