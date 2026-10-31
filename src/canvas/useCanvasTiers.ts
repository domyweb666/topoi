import { useEffect, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { queryBounds } from '../store/spatialIndex'
import { getVisibleBounds } from './Viewport'
import { computeFoveaIds } from './foveaIds'

// 視口內卡片(visibleIds)與 DOM tier 卡片(closeIds)的計算,整段搬出 React render
// (2026-10-31,DECISIONS 同日條目「C」)。
//
// 之前 InfiniteCanvas 用 useCameraStore() 整包訂閱相機,平移每一幀整個元件連同
// hook 鏈重跑一次,trace 量到平移期間 JS 平均每幀 2.4ms。這裡改成:
// - 相機與 placements 的變動只「排程」一次 rAF(多次變動合併成一幀一次)
// - rAF 裡算 bounds → rbush → fovea,全部在 React 外面
// - 只有 id 集合真的變了才 setState;同一組 id 回同一個 array ref,React 直接 bail out
// 所以穩態平移(視口內的卡沒變)InfiniteCanvas 一次都不 render。
//
// 2026-05-11 B3 / L1 的兩個守則照舊:編輯 md 不換 placements Map ref 所以不觸發;
// 集合相同時保留舊陣列(含舊排序),不付 sort 成本。
type Args = {
  effectiveW: number
  sizeH: number
  editingId: string | null
}

export function useCanvasTiers({ effectiveW, sizeH, editingId }: Args) {
  const [visibleIds, setVisibleIds] = useState<string[]>([])
  const [closeIds, setCloseIds] = useState<string[]>([])
  const [farCount, setFarCount] = useState(0)

  useEffect(() => {
    if (effectiveW <= 0 || sizeH <= 0) {
      // size 還沒量到(或 sidebar 把寬度吃光):清空,等量到再算
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 刻意:size 歸零時同步清空
      setVisibleIds([])
      setCloseIds([])
      setFarCount(0)
      return
    }
    let rafId: number | null = null
    let current: string[] = []

    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(recompute)
    }
    const recompute = () => {
      rafId = null
      const cam = useCameraStore.getState()
      const next = queryBounds(getVisibleBounds(cam, effectiveW, sizeH))
      // membership 比較:穩態平移 id 集合不變,保留舊陣列(含舊排序),不付 sort
      let same = next.length === current.length
      if (same) {
        const nextSet = new Set(next)
        for (let i = 0; i < current.length; i++) {
          if (!nextSet.has(current[i])) {
            same = false
            break
          }
        }
      }
      if (!same) {
        // 集合真的變了才 sort 一次:順序要有決定性,CanvasLayer 疊放順序才不抖
        next.sort()
        current = next
        setVisibleIds(next)
      }
      const fovea = computeFoveaIds({
        visibleIds: current,
        cam,
        effectiveW,
        sizeH,
        editingId,
      })
      // computeFoveaIds 同集合回同 ref → setState 同值 → React 不 render
      setCloseIds(fovea.closeIds)
      setFarCount(fovea.farCount)
      // 每幀最多放兩張新卡進 DOM,還有卡在排隊就下一幀再算一次
      if (fovea.pending) schedule()
    }

    recompute()
    let lastPlacements = useCardStore.getState().placements
    const unsubCards = useCardStore.subscribe((state) => {
      if (state.placements === lastPlacements) return
      lastPlacements = state.placements
      schedule()
    })
    const unsubCam = useCameraStore.subscribe(schedule)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsubCards()
      unsubCam()
    }
  }, [effectiveW, sizeH, editingId])

  return { visibleIds, closeIds, farCount }
}
