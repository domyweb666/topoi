import { useEffect, useRef, useState } from 'react'
import { CardView } from '../card/CardView'
import { useCardStore } from '../store/cardStore'
import { hasFailed, hasSnapshot, onSnapshotLoaded } from './cardSnapshotCache'
import type { SnapKey } from './cardSnapshotCache'

// 主動背景預生 snapshot:啟動後**並行** 4 槽掛 CardView 到看不見的角落,
// 觸發原本的 useCardSnapshot 拍照流程,任一槽完成 → 從 queue 補下一張。
//
// 為什麼 4 槽:配合 snapshotScheduler concurrency=2,4 槽預先排隊讓 scheduler
// 不會閒置(任務切換沒有 gap)。槽數再多沒幫助(scheduler 是瓶頸)。
//
// 為什麼不用「直接呼叫 domToCanvas」:拍照邏輯本來就在 useCardSnapshot 裡
// (包含等字體、設 dpr、處理 dimmed/collapsed 等),reuse 它最穩。
//
// 跳卡規則(在 queue 建立時就 filter):
// - 沒 placement → 跳(只在卡片庫裡,不在白板上)
// - placement.collapsed → 跳(useCardSnapshot 對其無作為)
// - hasSnapshot 已命中 → 跳
// - hasFailed → 跳(避免無限重試空白/透明卡)
//
// **重點:setActiveSlots 的 updater 不能含 side effect**(StrictMode 雙叫
// updater 會把 nextIdxRef 撐爆 → 槽位空轉直到 timeout)。所有計算搬到
// setState 外面同步做完,setState 收到的是最終結果不是計算 fn。

const PARALLEL_COUNT = 4
const TIMEOUT_MS = 30000

function buildSnapKey(cardId: string): SnapKey | null {
  const card = useCardStore.getState().cards.get(cardId)
  const placement = useCardStore.getState().placements.get(cardId)
  if (!card || !placement) return null
  const color = (card.metadata['color'] as string | undefined) ?? null
  return {
    cardId,
    updatedAt: card.updatedAt,
    color,
    collapsed: false,
    width: placement.width,
    height: placement.height,
  }
}

function isCardDone(cardId: string): boolean {
  const key = buildSnapKey(cardId)
  if (!key) return true
  return hasSnapshot(key) || hasFailed(key)
}

export function SnapshotPreloader() {
  const [queue, setQueue] = useState<string[]>([])
  const [activeSlots, setActiveSlots] = useState<(string | null)[]>(
    () => new Array(PARALLEL_COUNT).fill(null),
  )

  // 用 ref 持有「當下真正的 activeSlots」,讓 refillSlots 同步讀寫,
  // 避免靠 setState 的 functional updater(StrictMode 會雙叫 → side effect 跑兩次)
  const activeSlotsRef = useRef<(string | null)[]>(activeSlots)
  activeSlotsRef.current = activeSlots

  const nextIdxRef = useRef(0)
  const slotStartTimeRef = useRef<(number | null)[]>(
    new Array(PARALLEL_COUNT).fill(null),
  )

  // 啟動時 / 卡片增刪時重建 queue
  const cardsCount = useCardStore((s) => s.cards.size)
  const placementsCount = useCardStore((s) => s.placements.size)
  useEffect(() => {
    const cards = useCardStore.getState().cards
    const placements = useCardStore.getState().placements
    const need: string[] = []
    cards.forEach((_, cardId) => {
      const p = placements.get(cardId)
      if (!p || p.collapsed) return
      const key = buildSnapKey(cardId)
      if (!key) return
      if (hasSnapshot(key) || hasFailed(key)) return
      need.push(cardId)
    })
    setQueue(need)
    nextIdxRef.current = 0
    // 初始化 4 槽
    const initial: (string | null)[] = []
    const startTimes: (number | null)[] = []
    const now = Date.now()
    for (let i = 0; i < PARALLEL_COUNT; i++) {
      if (nextIdxRef.current < need.length) {
        initial.push(need[nextIdxRef.current])
        nextIdxRef.current++
        startTimes.push(now)
      } else {
        initial.push(null)
        startTimes.push(null)
      }
    }
    slotStartTimeRef.current = startTimes
    activeSlotsRef.current = initial
    setActiveSlots(initial)
  }, [cardsCount, placementsCount])

  // 槽位 refill 邏輯
  useEffect(() => {
    if (queue.length === 0) return
    let cancelled = false

    const refillSlots = () => {
      if (cancelled) return
      const startTimes = slotStartTimeRef.current
      const now = Date.now()
      const cur = activeSlotsRef.current
      const next: (string | null)[] = cur.slice()
      let changed = false

      for (let i = 0; i < next.length; i++) {
        const id = next[i]

        if (id === null) {
          // 空槽:從 queue 補
          if (nextIdxRef.current < queue.length) {
            next[i] = queue[nextIdxRef.current]
            nextIdxRef.current++
            startTimes[i] = now
            changed = true
          }
          continue
        }

        const startTime = startTimes[i] ?? now
        const expired = now - startTime > TIMEOUT_MS
        if (isCardDone(id) || expired) {
          if (expired) console.warn('[preloader] timeout for', id)
          if (nextIdxRef.current < queue.length) {
            next[i] = queue[nextIdxRef.current]
            nextIdxRef.current++
            startTimes[i] = now
          } else {
            next[i] = null
            startTimes[i] = null
          }
          changed = true
        }
      }

      if (changed) {
        activeSlotsRef.current = next
        setActiveSlots(next)
      }
    }

    const unsub = onSnapshotLoaded(refillSlots)
    const interval = window.setInterval(refillSlots, 5000)
    refillSlots()

    return () => {
      cancelled = true
      unsub()
      window.clearInterval(interval)
    }
  }, [queue])

  const hasAnyActive = activeSlots.some((id) => id !== null)
  if (!hasAnyActive) return null

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: -100000,
        top: 0,
        pointerEvents: 'none',
      }}
    >
      {activeSlots.map((id, i) =>
        id ? <CardView key={`slot-${i}-${id}`} cardId={id} /> : null,
      )}
    </div>
  )
}
