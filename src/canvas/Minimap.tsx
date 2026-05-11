import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'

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

  // 用 tick 節流 cardStore 變動;**用 100ms setTimeout,不是 16ms rAF**。
  // Minimap 是鳥瞰圖,使用者不需要 60Hz 即時跟拍游標 — 10Hz(每 100ms 更新一次)
  // 視覺上一樣順、且工作量直接降 6×。1001 fillRect × 60Hz 變 ×10Hz,差很多。
  //
  // 2026-05-11 多米回報 1000+ 卡片拖曳頓挫,Minimap 的 bounds 全掃 + canvas 全重畫
  // 是其中一個熱點。改 100ms 後配合 spatialIndex 增量,瓶頸進一步降低。
  const [tick, setTick] = useState(0)
  useEffect(() => {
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
  }, [])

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

  useEffect(() => {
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

    // 卡片用「白紙 + 淺灰細邊」風格(2026-05-11 多米要求 minimap 純粹是白紙感,不顯示文字)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#d0d4dc'
    ctx.lineWidth = 1
    const placements = useCardStore.getState().placements
    placements.forEach((p) => {
      const tl = w2m(p.x, p.y)
      const w = Math.max(1, p.width * transform.scale)
      const h = Math.max(1, p.height * transform.scale)
      ctx.fillRect(tl.x, tl.y, w, h)
      if (w > 1.5 && h > 1.5) ctx.strokeRect(tl.x + 0.5, tl.y + 0.5, w - 1, h - 1)
    })

    // 視口框 — 世界座標下的視口邊界(用 window 大小近似)
    const vw = window.innerWidth
    const vh = window.innerHeight
    const wMinX = -camX / camZoom
    const wMinY = -camY / camZoom
    const wMaxX = (vw - camX) / camZoom
    const wMaxY = (vh - camY) / camZoom
    const tl = w2m(wMinX, wMinY)
    const br = w2m(wMaxX, wMaxY)
    ctx.strokeStyle = '#1f8a5b'
    ctx.lineWidth = 1.5
    ctx.fillStyle = 'rgba(31, 138, 91, 0.10)'
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, transform, camX, camY, camZoom])

  // 點 / 拖視口框 = 跳到該位置
  const dragRef = useRef<{ pointerId: number } | null>(null)

  const jumpFromEvent = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const w = m2w(mx, my)
    useCameraStore.getState().panToWorld(w.x, w.y)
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
    jumpFromEvent(e)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    dragRef.current = null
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

  return (
    <canvas
      ref={canvasRef}
      className="cardbox-minimap"
      style={{ width: MM_W, height: MM_H }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  )
}
