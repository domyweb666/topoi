import { useEffect, useState } from 'react'
import { CardView } from '../card/CardView'
import { useCardStore } from '../store/cardStore'
import { hasFailed, hasSnapshot, onSnapshotLoaded } from './cardSnapshotCache'
import type { SnapKey } from './cardSnapshotCache'

// 主動背景預生 snapshot:啟動後一張一張掛 CardView 到看不見的角落,
// 觸發原本的 useCardSnapshot 拍照流程,完成 → 推進下一張。
//
// 為什麼不用「直接呼叫 domToCanvas」:
// 拍照邏輯本來就在 useCardSnapshot 裡(包含等字體、設 dpr、處理 dimmed/collapsed 等),
// 重寫一份只會落後;reuse 它最穩。代價:每張卡多一次 React mount,但 cap=1(一次只掛一張)
// 而且 hidden,實際成本 ~ React 一次 reconcile,小。
//
// 推進策略:
// 1. 用 onSnapshotLoaded 監聽「snapshot 進記憶體 cache」事件,當前卡 hasSnapshot
//    或進 hasFailed 就 advance
// 2. 安全網:每張卡最多等 8 秒(極端 markdown 拍不下來就跳)
// 3. 兩張卡之間插 50ms gap,讓主執行緒呼吸,優先讓使用者互動順
//
// 跳卡規則:
// - 沒 placement → 跳(只在卡片庫裡,不在白板上)
// - hasSnapshot 已命中 → 跳
// - hasFailed → 跳(避免無限重試空白/透明卡)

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

export function SnapshotPreloader() {
  const [queue, setQueue] = useState<string[]>([])
  const [idx, setIdx] = useState(0)

  // 啟動時:掃所有有 placement 但還沒 snapshot 的卡,入 queue
  // cards/placements 變動時(新增/刪除卡)整段重建 — 開銷小(只在添加卡片時觸發,
  // 而拖曳 movePlacement 不會改 cards 跟 placements 的 size 所以這個 effect 不重跑)
  const cardsCount = useCardStore((s) => s.cards.size)
  const placementsCount = useCardStore((s) => s.placements.size)
  useEffect(() => {
    const cards = useCardStore.getState().cards
    const placements = useCardStore.getState().placements
    const need: string[] = []
    cards.forEach((_, cardId) => {
      const p = placements.get(cardId)
      if (!p) return
      // 跟 useCardSnapshot bail 條件對齊:摺疊卡不會拍 snapshot
      // (CanvasLayer 摺疊路徑直接畫標題,不走 snapshot)
      if (p.collapsed) return
      const key = buildSnapKey(cardId)
      if (!key) return
      if (hasSnapshot(key) || hasFailed(key)) return
      need.push(cardId)
    })
    setQueue(need)
    setIdx(0)
  }, [cardsCount, placementsCount])

  // 推進邏輯:onSnapshotLoaded 觸發時檢查當前卡是否完成,完成則 advance
  // 超時(8 秒)也 advance
  const currentId = idx < queue.length ? queue[idx] : null
  useEffect(() => {
    if (!currentId) return
    let cancelled = false
    let timer: number | null = null

    const advance = () => {
      if (cancelled) return
      // 給主執行緒呼吸,user 互動優先
      timer = window.setTimeout(() => {
        if (cancelled) return
        setIdx((i) => i + 1)
      }, 50)
    }

    const checkDone = (): boolean => {
      const key = buildSnapKey(currentId)
      if (!key) return true
      return hasSnapshot(key) || hasFailed(key)
    }

    // 立即檢查:可能 mount 那一瞬間就跑完(快取已在)
    if (checkDone()) {
      advance()
      return () => {
        cancelled = true
        if (timer !== null) window.clearTimeout(timer)
      }
    }

    // 訂閱 snapshot loaded 事件
    const unsub = onSnapshotLoaded(() => {
      if (cancelled) return
      if (checkDone()) advance()
    })

    // 安全網:30 秒沒進來就跳。snapshotScheduler 是 serial queue,使用者拖曳時
    // 會優先處理視口內卡片的 snapshot,preloader 排在後面要等較久。30 秒夠寬鬆。
    const timeoutId = window.setTimeout(() => {
      if (cancelled) return
      console.warn('[preloader] timeout for', currentId)
      advance()
    }, 30000)

    return () => {
      cancelled = true
      unsub()
      window.clearTimeout(timeoutId)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [currentId])

  if (!currentId) return null

  // 看不見的角落掛當前卡。注意:
  // - CardView 內部用 placement.x/y 做絕對定位 → 整個飄到螢幕外
  // - 不能用 visibility: hidden:會讓子層繼承,modern-screenshot 拍出來空白
  // - 不能 overflow:hidden + 小尺寸限制:絕對定位子元素 layout 不受影響但會被
  //   modern-screenshot 拿不到正確 box
  // - 父層 fixed/left:-100000 已經足夠讓使用者看不到,不需要額外隱藏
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
      <CardView cardId={currentId} />
    </div>
  )
}
