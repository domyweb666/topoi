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
  // 4 個槽位,每位裝一張當前正在處理的 cardId。null 代表槽閒置。
  const [activeSlots, setActiveSlots] = useState<(string | null)[]>(
    () => new Array(PARALLEL_COUNT).fill(null),
  )
  // 下一個要取的 queue index;ref 讓 closure 看得到最新值
  const nextIdxRef = useRef(0)
  // 每槽進場時間戳,用於 timeout 偵測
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
        initial.push(need[nextIdxRef.current++])
        startTimes.push(now)
      } else {
        initial.push(null)
        startTimes.push(null)
      }
    }
    slotStartTimeRef.current = startTimes
    setActiveSlots(initial)
  }, [cardsCount, placementsCount])

  // 槽位 refill 邏輯:任何槽完成(或 timeout)→ 補下一張
  useEffect(() => {
    if (queue.length === 0) return
    let cancelled = false

    const refillSlots = () => {
      if (cancelled) return
      setActiveSlots((prev) => {
        const startTimes = slotStartTimeRef.current
        const now = Date.now()
        let changed = false
        const next = prev.map((id, slotIdx) => {
          // 空槽:從 queue 補
          if (id === null) {
            if (nextIdxRef.current < queue.length) {
              changed = true
              startTimes[slotIdx] = now
              return queue[nextIdxRef.current++]
            }
            return null
          }
          // 完成 / timeout → 換下一張
          const startTime = startTimes[slotIdx] ?? now
          const expired = now - startTime > TIMEOUT_MS
          if (isCardDone(id) || expired) {
            if (expired) console.warn('[preloader] timeout for', id)
            if (nextIdxRef.current < queue.length) {
              changed = true
              startTimes[slotIdx] = now
              return queue[nextIdxRef.current++]
            }
            changed = true
            startTimes[slotIdx] = null
            return null
          }
          return id
        })
        return changed ? next : prev
      })
    }

    // 事件驅動:snapshot 進 cache 就檢查所有槽
    const unsub = onSnapshotLoaded(refillSlots)
    // 安全網:5 秒輪詢一次,處理 timeout 跟 onSnapshotLoaded 漏網
    const interval = window.setInterval(refillSlots, 5000)
    // 立即跑一次(處理槽位已塞的卡也許 cache 已有的情況)
    refillSlots()

    return () => {
      cancelled = true
      unsub()
      window.clearInterval(interval)
    }
  }, [queue])

  // 全空 → 不渲染
  const hasAnyActive = activeSlots.some((id) => id !== null)
  if (!hasAnyActive) return null

  // 看不見的角落掛 4 張卡。CardView 內部用 placement.x/y 做絕對定位 → 整個飄到螢幕外。
  // 不能用 visibility:hidden(modern-screenshot 會拍出空白)。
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
