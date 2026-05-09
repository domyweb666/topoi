import { useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'

const MM_W = 240
const MM_H = 160
const MARGIN = 100 // 世界邊距,讓最邊緣的卡片不貼著 minimap 邊框

// 整片白板的鳥瞰圖。CLAUDE.md §6 原罪 1(空間記憶)解方:
// 隨時看到所有卡片位置 + 當前視口在哪裡,點擊 minimap 跳轉
export function Minimap() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const placements = useCardStore((s) => s.placements)
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const camZoom = useCameraStore((s) => s.zoom)

  // 世界邊界 — 含所有卡片 + margin。用 useMemo 只在 placements ref 變動時重算
  const bounds = useMemo(() => {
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
  }, [placements])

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

    // 卡片 dots
    ctx.fillStyle = '#c8d0d8'
    placements.forEach((p) => {
      const tl = w2m(p.x, p.y)
      const w = Math.max(1, p.width * transform.scale)
      const h = Math.max(1, p.height * transform.scale)
      ctx.fillRect(tl.x, tl.y, w, h)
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
    ctx.strokeStyle = '#7c5cff'
    ctx.lineWidth = 1.5
    ctx.fillStyle = 'rgba(124, 92, 255, 0.10)'
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
  }, [placements, transform, camX, camY, camZoom])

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
