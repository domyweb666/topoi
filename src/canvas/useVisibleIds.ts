import { useEffect, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { queryBounds } from '../store/spatialIndex'
import type { Bounds } from './Viewport'

// 把 queryBounds(...) 結果計算搬出 React render path,避免 InfiniteCanvas
// 因為 placements 變動而重跑整個 render(再連帶把 visibleIds 算成新 array)
//
// 設計重點:拖一張卡時 placements 會頻繁變,但**視口內的 id 集合通常不變**(被拖
// 的卡還在視口內)。我們只在 id 集合「結構性改變」(有 id 進來/離開)才回傳新陣列;
// 其他時候保留前一次的 array ref → InfiniteCanvas 不會 re-render → CanvasLayer
// 不會被父層觸發重畫
//
// B3 收斂(2026-05-11):
// 1. 改成只在 placements Map ref 變動時 schedule — 編輯卡片 md 不會觸發,免除
//    打字時的隱形稅(原本 queryBounds + sort 跑 0.5-2ms)
// 2. 多次 schedule 用 rAF 合併,確保一幀內最多一次 queryBounds
export function useVisibleIds(bounds: Bounds | null): string[] {
  const [ids, setIds] = useState<string[]>([])

  // bounds 消失(例如 size 還沒量到)→ 清空。放 render 期間調整而不是 effect,
  // 少一次「先 render 舊 ids 再清」的中間幀
  if (!bounds && ids.length > 0) {
    setIds([])
  }

  // effect deps 用原始值展開,避免 bounds 物件每次 render 換 identity 觸發重訂閱
  const hasBounds = bounds !== null
  const { minX, minY, maxX, maxY } = bounds ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  useEffect(() => {
    if (!hasBounds) return

    const b: Bounds = { minX, minY, maxX, maxY }
    const recompute = () => {
      const next = queryBounds(b)
      setIds((prev) => {
        // membership 比較(L1):穩態 pan(id 集合不變)是每幀熱路徑,先用 Set
        // 比對集合是否相同 — 相同就保留舊陣列(含舊排序),完全不付 sort 成本。
        // 鳥瞰 zoom 0.05 時 10k 張全可見,之前每幀一次 O(10k log 10k) 字串排序
        if (prev.length === next.length) {
          const nextSet = new Set(next)
          let same = true
          for (let i = 0; i < prev.length; i++) {
            if (!nextSet.has(prev[i])) {
              same = false
              break
            }
          }
          if (same) return prev
        }
        // 集合真的變了才 sort 一次:回傳陣列的順序要有決定性,
        // 保住 CanvasLayer 疊放順序不因 rbush 查詢順序抖動
        next.sort()
        return next
      })
    }

    recompute()

    let rafId: number | null = null
    let lastPlacements = useCardStore.getState().placements
    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        recompute()
      })
    }
    const unsub = useCardStore.subscribe((state) => {
      // 只在 placements Map ref 真的換過才重算(編輯 md 不會換 Map ref)
      if (state.placements === lastPlacements) return
      lastPlacements = state.placements
      schedule()
    })
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsub()
    }
  }, [hasBounds, minX, minY, maxX, maxY])

  return ids
}
