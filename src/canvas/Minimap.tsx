import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, SVGProps } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { IconChevronDown } from '../card/icons'
import { animateCameraTo, cancelCameraAnimation } from './cameraAnimation'
import { visibleCenterScreen, visibleRect } from '../app/canvasNav'
import { useThemeStore } from '../app/themeStore'
import { useAccentStore } from '../app/accentStore'
import { pal, selectColor } from './canvasPalette'

const MM_W = 240
const MM_H = 160
const MARGIN = 100 // 世界邊距,讓最邊緣的卡片不貼著 minimap 邊框

// 整片白板的鳥瞰圖。CLAUDE.md §6 原罪 1(空間記憶)解方:
// 隨時看到所有卡片位置 + 當前視口在哪裡,點擊 minimap 跳轉
//
// 2026-05-11 重構:不再訂閱 placements(避免拖一張卡時整個 minimap 重畫所有卡)。
// 改用 rAF + useCardStore.subscribe,store 變動只是排程一次 rAF;draw 內部用
// getState() 即時讀 placements。bounds 跟 visibility 判斷由 placementsTick 觸發更新。
export function Minimap() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const camZoom = useCameraStore((s) => s.zoom)
  // 切深淺色要重烤卡片色塊(色票在 pal() 裡,effect 本身不認得)
  const theme = useThemeStore((s) => `${s.resolved}${s.forced ? '-forced' : ''}`)
  // 視框是互動色:換系統強調色要重畫(併進 theme 這個依賴字串,不用多一個 effect 依賴)
  const accent = useAccentStore((s) => s.current?.accent ?? '')
  const themeKey = theme + accent
  const collapsedPref = useUiStore((s) => s.minimapCollapsed)
  // 預設收合(多米 2026-11-01:右下角那塊很吃效能、平常也不看);點地圖鈕才展開,
  // 設過就記住。收合時下面的烤圖 / 視口框 / store 訂閱全部不跑,展開那一刻才畫
  const collapsed = collapsedPref ?? true
  // 視口框扣側欄(F4):面板開關 / 拉寬時框要跟著重畫,相機沒動也要
  const leftPanelOpen = useUiStore((s) => s.leftPanelOpen)
  const aiPanelOpen = useUiStore((s) => s.aiPanelOpen)
  const leftSidebarWidth = useUiStore((s) => s.leftSidebarWidth)
  const aiPanelWidth = useUiStore((s) => s.aiPanelWidth)

  // 用 tick 節流 cardStore 變動;**用 100ms setTimeout,不是 16ms rAF**。
  // Minimap 是鳥瞰圖,使用者不需要 60Hz 即時跟拍游標 — 10Hz(每 100ms 更新一次)
  // 視覺上一樣順、且工作量直接降 6×。1001 fillRect × 60Hz 變 ×10Hz,差很多。
  //
  // 2026-05-11 多米回報 1000+ 卡片拖曳頓挫,Minimap 的 bounds 全掃 + canvas 全重畫
  // 是其中一個熱點。改 100ms 後配合 spatialIndex 增量,瓶頸進一步降低。
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (collapsed) return
    let timer: number | null = null
    const schedule = () => {
      if (timer !== null) return
      timer = window.setTimeout(() => {
        timer = null
        setTick((t) => t + 1)
      }, 100)
    }
    const unsub = useCardStore.subscribe(schedule)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      unsub()
    }
  }, [collapsed])

  // 預設隱藏:符合下列任一條件才顯示
  //   1. 鏡頭縮放縮到 < 0.7(白板縮小,進入鳥瞰心智)
  //   2. 世界範圍 > 視口的 1.5 倍(內容多到一個視口塞不下)
  // 為什麼有兩條:單純看 bounds 在「卡片不多但縮很遠」時不會觸發,
  // user 期待縮小白板就出 minimap,所以加上 zoom 判斷
  const SHOW_RATIO = 1.5
  const SHOW_ZOOM = 0.7

  // 世界邊界 — 含所有卡片 + margin。tick 驅動更新(每幀最多一次)
  const bounds = useMemo(() => {
    const placements = useCardStore.getState().placements
    if (placements.size === 0) {
      return { minX: -500, minY: -500, maxX: 500, maxY: 500 }
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    placements.forEach((p) => {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x + p.width > maxX) maxX = p.x + p.width
      if (p.y + p.height > maxY) maxY = p.y + p.height
    })
    return {
      minX: minX - MARGIN,
      minY: minY - MARGIN,
      maxX: maxX + MARGIN,
      maxY: maxY + MARGIN,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  // 世界 → minimap 座標的縮放參數
  const transform = useMemo(() => {
    const worldW = bounds.maxX - bounds.minX
    const worldH = bounds.maxY - bounds.minY
    const scale = Math.min(MM_W / worldW, MM_H / worldH)
    const visW = worldW * scale
    const visH = worldH * scale
    const offsetX = (MM_W - visW) / 2
    const offsetY = (MM_H - visH) / 2
    return { scale, offsetX, offsetY }
  }, [bounds])

  // 世界座標 → minimap canvas px
  const w2m = (wx: number, wy: number) => ({
    x: (wx - bounds.minX) * transform.scale + transform.offsetX,
    y: (wy - bounds.minY) * transform.scale + transform.offsetY,
  })

  // minimap canvas px → 世界座標
  const m2w = (mx: number, my: number) => ({
    x: (mx - transform.offsetX) / transform.scale + bounds.minX,
    y: (my - transform.offsetY) / transform.scale + bounds.minY,
  })

  // 雙層拆分(2026-07-11 H1):卡片色塊烤進 offscreen canvas,只在 tick(10Hz)/
  // transform 變動時重畫;camera 每幀變動的 effect(下方)只 drawImage 這張 + 畫視口框。
  // 之前 camera 一動整段全卡重畫,10k 卡 × 60Hz = 每秒上百萬次 rect 呼叫,
  // 而 minimap 恰好在最需要 60fps 的鳥瞰 pan/zoom 時才顯示。
  const offscreenRef = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (collapsed) return
    let off = offscreenRef.current
    if (!off) {
      off = document.createElement('canvas')
      offscreenRef.current = off
    }
    const dpr = window.devicePixelRatio || 1
    if (off.width !== MM_W * dpr || off.height !== MM_H * dpr) {
      off.width = MM_W * dpr
      off.height = MM_H * dpr
    }
    const ctx = off.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, MM_W, MM_H)

    // 卡片用「白紙 + 淺灰細邊」風格(2026-05-11 多米要求 minimap 純粹是白紙感,不顯示文字);深色時是深灰紙
    ctx.fillStyle = pal().minimapBg
    ctx.strokeStyle = pal().minimapBorder
    ctx.lineWidth = 1
    const placements = useCardStore.getState().placements
    placements.forEach((p) => {
      const tl = w2m(p.x, p.y)
      const w = Math.max(1, p.width * transform.scale)
      const h = Math.max(1, p.height * transform.scale)
      ctx.fillRect(tl.x, tl.y, w, h)
      if (w > 1.5 && h > 1.5) ctx.strokeRect(tl.x + 0.5, tl.y + 0.5, w - 1, h - 1)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, transform, collapsed, themeKey])

  useEffect(() => {
    if (collapsed) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== MM_W * dpr || canvas.height !== MM_H * dpr) {
      canvas.width = MM_W * dpr
      canvas.height = MM_H * dpr
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, MM_W, MM_H)

    // 底圖:offscreen 上已烤好的卡片色塊(上方 effect 先宣告,同一次 commit 先跑)
    const off = offscreenRef.current
    if (off) ctx.drawImage(off, 0, 0, MM_W, MM_H)

    // 視口框 — 世界座標下「看得到的白板」邊界。2026-11-01 F4:以前用整個 window 算,
    // 側欄開著時框比實際看得到的區域大一截;改扣掉兩側面板與頂部工具列
    const vr = visibleRect()
    const wMinX = (vr.left - camX) / camZoom
    const wMinY = (vr.top - camY) / camZoom
    const wMaxX = (vr.left + vr.width - camX) / camZoom
    const wMaxY = (vr.top + vr.height - camY) / camZoom
    const tl = w2m(wMinX, wMinY)
    const br = w2m(wMaxX, wMaxY)
    ctx.strokeStyle = selectColor()
    ctx.lineWidth = 1.5
    ctx.fillStyle = pal().minimapView
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, transform, camX, camY, camZoom, leftPanelOpen, aiPanelOpen, leftSidebarWidth, aiPanelWidth, collapsed, themeKey])

  // 點 / 拖視口框 = 跳到該位置
  const dragRef = useRef<{ pointerId: number } | null>(null)

  // 拖曳中的 pointermove 用 rAF 合併(照 useGestures.ts 的 pendingDx/rafId 模式):
  // 120Hz 滑鼠下每個事件直接 panToWorld 會每事件觸發一次整條 camera 訂閱鏈
  const pendingJumpRef = useRef<{ x: number; y: number } | null>(null)
  const jumpRafRef = useRef<number | null>(null)

  // 把世界點擺到「可見白板中心」(F4 之後視口框是扣掉側欄畫的,跳的時候也要以同一個中心算,
  // 不然側欄開著時框會跟游標差半個側欄寬)
  const cameraCenteredOn = (wx: number, wy: number) => {
    const { zoom } = useCameraStore.getState()
    const c = visibleCenterScreen()
    return { zoom, x: c.x - wx * zoom, y: c.y - wy * zoom }
  }

  const flushJump = () => {
    jumpRafRef.current = null
    const p = pendingJumpRef.current
    if (!p) return
    pendingJumpRef.current = null
    // 拖曳是直接操作,每幀到位;點下去那一刻起飛的動畫(jumpFromEvent)要先取消,不然兩邊搶相機
    cancelCameraAnimation()
    useCameraStore.getState().setCamera(cameraCenteredOn(p.x, p.y))
  }

  useEffect(() => {
    return () => {
      if (jumpRafRef.current !== null) cancelAnimationFrame(jumpRafRef.current)
    }
  }, [])

  // 點一下 = 飛過去(鏡頭動畫);拖曳才是每幀到位
  const jumpFromEvent = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const w = m2w(mx, my)
    animateCameraTo(cameraCenteredOn(w.x, w.y), { duration: 'auto', center: visibleCenterScreen() })
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { pointerId: e.pointerId }
    jumpFromEvent(e)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    // 先換算成世界座標再存 pending(m2w 依賴的 bounds/transform 最多 100ms 更新一次,
    // 拖曳當下取值即可),rAF 只 flush 最新一筆
    pendingJumpRef.current = m2w(e.clientX - rect.left, e.clientY - rect.top)
    if (jumpRafRef.current === null) jumpRafRef.current = requestAnimationFrame(flushJump)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    dragRef.current = null
    // 放開前 flush 最後累積座標(對齊 useGestures onPointerUp,避免最後一格被吃掉)
    if (jumpRafRef.current !== null) {
      cancelAnimationFrame(jumpRafRef.current)
      flushJump()
    }
  }

  // 顯示判斷:世界 bounds(扣掉 MARGIN 才是真正的卡片範圍)是否超過視口 ×1.5
  // 沒卡片(預設 1000×1000 bounds — 已含 MARGIN)時 worldW/H 會是 1000,通常不會超門檻
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  const realWorldW = bounds.maxX - bounds.minX - MARGIN * 2
  const realWorldH = bounds.maxY - bounds.minY - MARGIN * 2
  const shouldShow =
    camZoom < SHOW_ZOOM ||
    realWorldW > vw * SHOW_RATIO ||
    realWorldH > vh * SHOW_RATIO
  if (!shouldShow) return null

  // 收合:只留一顆「地圖」鈕(10-31 是視窗窄於 700 才預設收;11-01 起一律預設收)
  if (collapsed) {
    return (
      <div className="cardbox-minimap-wrap" data-collapsed="true">
        <button
          type="button"
          className="cardbox-minimap-toggle"
          aria-label="展開鳥瞰圖"
          title="展開鳥瞰圖"
          onClick={() => useUiStore.getState().setMinimapCollapsed(false)}
        >
          <IconMap />
        </button>
      </div>
    )
  }

  return (
    <div className="cardbox-minimap-wrap" data-collapsed="false">
      <canvas
        ref={canvasRef}
        className="cardbox-minimap"
        role="img"
        aria-label="鳥瞰圖:整個白板與目前視口,點擊跳轉"
        style={{ width: MM_W, height: MM_H }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <button
        type="button"
        className="cardbox-minimap-toggle is-on-map"
        aria-label="收合鳥瞰圖"
        title="收合鳥瞰圖"
        onClick={() => useUiStore.getState().setMinimapCollapsed(true)}
      >
        <IconChevronDown width={14} height={14} />
      </button>
    </div>
  )
}

function IconMap(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} {...props}>
      <path d="M1.5 3.5v10l4-1.5 5 1.5 4-1.5v-10l-4 1.5-5-1.5z" />
      <path d="M5.5 2v10M10.5 3.5v10" />
    </svg>
  )
}
