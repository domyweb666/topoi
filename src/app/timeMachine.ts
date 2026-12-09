import { create } from 'zustand'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { appToast } from './dialogStore'
import { jumpToCard } from './canvasNav'
import { applyMetadataBatch } from '../history/historyStore'

// 時光機:隨機冒出一張很久沒動過的舊卡(CLAUDE.md 原罪 2「沒有偶然性」的解方之一)。
//
// 「多久沒看過」需要記錄每張卡的最後瀏覽時間,那要動資料模型(cardStore,要先問);
// 這版先用 updatedAt(最後編輯時間)近似:30 天沒改過的卡裡隨機挑一張。
// 都還不到 30 天(新使用者)就從最舊的那 20% 裡挑,讓按鈕永遠有反應。

// export:聚光燈提示(coachTriggers)用同一個門檻判斷「白板上有沒有舊卡可以翻」
export const STALE_MS = 30 * 24 * 60 * 60 * 1000
const FALLBACK_RATIO = 0.2
const DAY_MS = 24 * 60 * 60 * 1000

// 「這張先別再翻到」記在卡片 metadata(2026-12-09 第 6 期)。放 metadata 不放 localStorage:
// 換電腦、資料夾同步過去也要記得;卡片本體的型別不動(CLAUDE.md §2.3 預留擴充的欄位)
export const SKIP_KEY = 'timeMachineSkip'

export function isTimeMachineSkipped(card: Pick<Card, 'metadata'>): boolean {
  return card.metadata[SKIP_KEY] === true
}

// 純函式(單元測試直接餵資料):白板上、沒被標「別再翻到」的卡裡,這次可以抽的那一池
export function timeMachinePool(
  cards: ReadonlyMap<string, Card>,
  placements: ReadonlyMap<string, CardPlacement>,
  now: number,
  exclude: string | null = null,
): string[] {
  const onBoard: { id: string; updatedAt: number }[] = []
  cards.forEach((c) => {
    if (placements.has(c.id) && !isTimeMachineSkipped(c)) onBoard.push({ id: c.id, updatedAt: c.updatedAt })
  })
  if (onBoard.length === 0) return []

  let pool = onBoard.filter((c) => now - c.updatedAt >= STALE_MS)
  if (pool.length === 0) {
    onBoard.sort((a, b) => a.updatedAt - b.updatedAt)
    pool = onBoard.slice(0, Math.max(1, Math.ceil(onBoard.length * FALLBACK_RATIO)))
  }
  if (pool.length > 1 && exclude !== null) pool = pool.filter((c) => c.id !== exclude)
  return pool.map((c) => c.id)
}

// 同一輪不要連續抽到同一張
let lastPicked: string | null = null

export function pickTimeMachineCard(now = Date.now(), rand: () => number = Math.random): string | null {
  const { cards, placements } = useCardStore.getState()
  const pool = timeMachinePool(cards, placements, now, lastPicked)
  if (pool.length === 0) return null
  const pick = pool[Math.floor(rand() * pool.length)]
  lastPicked = pick
  return pick
}

export function daysSince(ts: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - ts) / DAY_MS))
}

// 偶遇卡(TimeMachineSheet 顯示)。2026-12-09 第 6 期:以前按下去鏡頭直接飛過去、浮 6 秒提示;
// 改成先停在一張偶遇卡上,讓人決定要不要過去、要不要換一張。鏡頭不動,看完不想去就原地關掉。
// nonce 讓換一張抽到同一張(白板只剩一張可抽)時畫面也知道是新的一輪
export type TimeMachineEncounter = { cardId: string; nonce: number }
export const useTimeMachine = create<{ encounter: TimeMachineEncounter | null; close: () => void }>((set) => ({
  encounter: null,
  close: () => set({ encounter: null }),
}))

export function openTimeMachine(): void {
  const id = pickTimeMachineCard()
  if (!id) {
    useTimeMachine.setState({ encounter: null })
    appToast(useCardStore.getState().placements.size === 0 ? '白板上還沒有卡片' : '能翻的卡都被標成別再翻到了')
    return
  }
  useTimeMachine.setState({ encounter: { cardId: id, nonce: Date.now() } })
}

// 飛過去看:跟改版前按下時光機一樣,只看不開編輯
export function flyToEncounter(): void {
  const enc = useTimeMachine.getState().encounter
  if (!enc) return
  useTimeMachine.setState({ encounter: null })
  jumpToCard(enc.cardId, true)
}

// 這張先別再翻到:走 metadata 批次寫入的共用入口,Ctrl+Z 或 toast 的「復原」收得回來。標完接著翻下一張,
// 按這顆的人通常還想繼續翻
export function skipEncounter(): void {
  const enc = useTimeMachine.getState().encounter
  if (!enc) return
  const card = useCardStore.getState().cards.get(enc.cardId)
  if (!card) return
  const before = { [SKIP_KEY]: card.metadata[SKIP_KEY] }
  applyMetadataBatch([{ id: card.id, before, after: { [SKIP_KEY]: true } }])
  // 「復原」直接把旗標寫回去(另一筆 history),不呼叫 undo:按之前若做了別的事,undo 會收錯那一步
  appToast('時光機不會再翻到這張', 'info', {
    action: {
      label: '復原',
      onClick: () => applyMetadataBatch([{ id: card.id, before: { [SKIP_KEY]: true }, after: before }]),
    },
  })
  openTimeMachine()
}
