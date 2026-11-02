import { useEffect, useLayoutEffect, useRef } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { useLinkStore } from '../link/linkStore'
import { useThemeStore } from '../app/themeStore'
import { useAccentStore } from '../app/accentStore'
import { drawCanvasLayer } from './canvasLayerDraw'

interface Props {
  // 視口內所有卡片 ID。tier 策略由 zoom 決定(見 draw 函式內部註解)
  allIds: string[]
  // 走 DOM tier 的卡片 ID。CanvasLayer 對這些卡什麼都不畫,讓上層 DOM 自己畫:
  // canvas 要是在 DOM 卡下面多畫一層內容,pan 時兩層不同步看起來像有殘影
  domIds: Set<string>
  size: { w: number; h: number }
  // 聚焦模式:有卡片正在編輯時,遠景色塊層整體變暗(編輯卡一定是 DOM tier,不在此層)
  focusMode?: boolean
}

// Plan B:自寫 canvas markdown render(取代 html-to-image snap),完整實作見 cardCanvasRenderer.ts
// 不再依賴 snap cache;每 frame 重畫,parse 結果靠 WeakMap 快取
//
// 2026-05-11 重構:
// - 不再訂閱 placements / cards Map(避免 movePlacement 的 Map ref 變動把整個
//   CanvasLayer 拉去 re-render → useEffect 重跑 → 整張 canvas 重畫)
// - 改成內部 rAF 迴圈 + useCardStore.subscribe;store 任何變動只是「排程」一次 rAF,
//   多次 schedule 自動合併 → 拖曳 120Hz pointermove 也只畫 60fps
// - props(allIds/size)變動也只是排程,不直接觸發 useEffect 整段重跑
//
// 2026-05-11 B4:
// - cam 不從 props 拿,改 useCameraStore.getState() 直取 + subscribe 排程
//   原本 cam.x/y/zoom 在 useEffect deps 裡 → 每幀 cam 變動 effect 整段重執行
//   (cancel rAF + 重新 subscribe x2 + new closure),60Hz 累計 ~3ms/sec 開銷
//   現在 effect 只在 mount/size/tagFilter 變動才重執行
export function CanvasLayer({ allIds, domIds, size, focusMode = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scheduleRef = useRef<(() => void) | null>(null)
  const tagFilter = useUiStore((s) => s.tagFilter)

  // 把最新 props 鎖進 ref,讓 rAF callback 永遠讀到 fresh 值(不重建 callback)。
  // useLayoutEffect 同步:rAF / store 訂閱都在 commit 之後才觸發 draw,
  // layout effect 又比下面排程用的 useEffect 先跑,讀到的一定是本次 render 的值
  const propsRef = useRef({ allIds, domIds, size, tagFilter })
  useLayoutEffect(() => {
    propsRef.current = { allIds, domIds, size, tagFilter }
  })

  useEffect(() => {
    let rafId: number | null = null

    // 鏡頭沒動也要再畫的那一幀:換層淡入淡出、標題重排的淡入淡出接著畫;縮放剛停手,等一下再畫一次讓標題重排
    let wakeTimer: number | null = null
    const draw = () => {
      rafId = null
      const canvas = canvasRef.current
      if (!canvas) return
      const wait = drawCanvasLayer(canvas, propsRef.current)
      if (wait === 0) schedule()
      else if (wait !== Infinity) {
        if (wakeTimer !== null) window.clearTimeout(wakeTimer)
        wakeTimer = window.setTimeout(() => {
          wakeTimer = null
          schedule()
        }, wait)
      }
    }

    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(draw)
    }
    scheduleRef.current = schedule

    // 初始畫 + cardStore / cameraStore 變動 → 排程 rAF
    // 不依賴 useEffect deps 觸發 — cam 每幀變化會讓 effect 每幀重執行,代價是
    // cancel rAF + 重 subscribe x2,60Hz 累計幾 ms/sec。改成 store subscribe
    // 就能讓 effect 只在 mount/size/tagFilter 變動時重執行
    schedule()
    const unsubCard = useCardStore.subscribe(schedule)
    const unsubCam = useCameraStore.subscribe(schedule)
    const unsubSelection = useSelectionStore.subscribe(schedule)
    // 找路層的連線 / 角標 / 拉線落點框都畫在這張 canvas 上(第 2 期):連線增刪、選中哪條線、
    // 拉線中的落點、聚焦模式換卡都要重畫。拉線中每個 pointermove 都會排一次,rAF 合併成每幀一次
    const unsubLinks = useLinkStore.subscribe(schedule)
    const unsubLinkSel = useLinkSelection.subscribe(schedule)
    const unsubDraft = useLinkDraft.subscribe(schedule)
    const unsubEditing = useEditingStore.subscribe(schedule)
    // 切深淺色:色票換了,整張重畫一次
    const unsubTheme = useThemeStore.subscribe(schedule)
    // 換系統強調色:選取框與選中連線的色換了
    const unsubAccent = useAccentStore.subscribe(schedule)
    // 設定頁改完整卡片的門檻:找路卡片的標題字級從門檻算(cardCanvasTitle.titleOwnPx),鏡頭沒動也要重畫
    const unsubFullZoom = useUiStore.subscribe((s, prev) => {
      if (s.fullCardZoom !== prev.fullCardZoom) schedule()
    })
    return () => {
      scheduleRef.current = null
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (wakeTimer !== null) window.clearTimeout(wakeTimer)
      unsubCard()
      unsubCam()
      unsubSelection()
      unsubLinks()
      unsubLinkSel()
      unsubDraft()
      unsubEditing()
      unsubTheme()
      unsubAccent()
      unsubFullZoom()
    }
  }, [])

  useEffect(() => {
    scheduleRef.current?.()
  }, [allIds, domIds, size.w, size.h, tagFilter])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: size.w,
        height: size.h,
        pointerEvents: 'none',
        // 聚焦模式調淡、延遲(2026-11-01,跟 App.css 的近景卡同一組數字):0.55、350ms 後才暗,退出立刻亮
        opacity: focusMode ? 0.55 : 1,
        transition: focusMode ? 'opacity 240ms ease 350ms' : 'opacity 180ms ease',
      }}
    />
  )
}
