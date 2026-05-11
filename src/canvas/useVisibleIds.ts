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
export function useVisibleIds(bounds: Bounds | null): string[] {
  const [ids, setIds] = useState<string[]>([])

  useEffect(() => {
    if (!bounds) {
      setIds((prev) => (prev.length === 0 ? prev : []))
      return
    }

    const recompute = () => {
      const next = queryBounds(bounds)
      next.sort()
      setIds((prev) => {
        if (prev.length === next.length) {
          let same = true
          for (let i = 0; i < next.length; i++) {
            if (prev[i] !== next[i]) {
              same = false
              break
            }
          }
          if (same) return prev
        }
        return next
      })
    }

    recompute()
    // cardStore 任何變動都重算;但 setIds 用結構比較把無效更新吃掉
    const unsub = useCardStore.subscribe(recompute)
    return unsub
  }, [bounds?.minX, bounds?.minY, bounds?.maxX, bounds?.maxY])

  return ids
}
