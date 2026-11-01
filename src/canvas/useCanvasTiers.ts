import { useEffect, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { queryBounds } from '../store/spatialIndex'
import { getVisibleBounds } from './Viewport'
import { computeFoveaIds, reportMountFrame } from './foveaIds'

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
  // 整層是 DOM 層還是 canvas 找路層(foveaIds 的遲滯):LinkRenderer 靠它決定要不要掛 SVG 連線
  const [highTier, setHighTier] = useState(true)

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
    // 幀長估計(G3):連續兩次 rAF 的間隔,夾在 4–20ms(背景分頁回來的那一下不算)。
    // 預設 16.7 = 60Hz;180Hz 的機器跑幾幀就會收斂到 5.6
    let frameMs = 16.7
    let lastRafTs = 0

    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(recompute)
    }
    const recompute = (ts?: number) => {
      rafId = null
      const now = ts ?? performance.now()
      if (lastRafTs > 0) {
        const dt = now - lastRafTs
        if (dt >= 4 && dt <= 20) frameMs = frameMs * 0.8 + dt * 0.2
      }
      lastRafTs = now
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
      // DOM 層可不可以用由 computeFoveaIds 一起回答:拉近換層的淡入期間還不算(SVG 連線跟 DOM 卡一起等淡完,
      // 這段由 canvas 畫連線)。另外問一次時間,淡完那一幀兩邊可能答案不同,SVG 連線就卡著不出來
      setHighTier(fovea.domTier)
      if (fovea.fresh > 0) {
        // 這幀 mount 了幾張卡:setTimeout(0) 在這幀的 style / layout / paint 之後才跑,
        // 跟 rAF 開始的時間差就是這幀主執行緒的工作量,拿去調下一幀的 mount 預算(G3)
        const mounted = fovea.fresh
        window.setTimeout(() => reportMountFrame(performance.now() - now, mounted, frameMs), 0)
      }
      // 這幀放不下的新卡還在排隊,下一幀再算一次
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
    // 設定頁改了完整卡片的門檻:鏡頭沒動也要重判這個 zoom 是哪一層
    const unsubFullZoom = useUiStore.subscribe((s, prev) => {
      if (s.fullCardZoom !== prev.fullCardZoom) schedule()
    })
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsubCards()
      unsubCam()
      unsubFullZoom()
    }
  }, [effectiveW, sizeH, editingId])

  return { visibleIds, closeIds, farCount, highTier }
}
