import { useEffect, useRef } from 'react'
import type { Camera } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'

interface Props {
  // 視口內**所有**卡片 ID(不分 tier)
  // Canvas 永遠把所有可見卡都畫成色塊,DOM tier 再疊在上面顯示文字
  // → tier 切換時 Canvas 已有色塊,沒視覺空白,感受平滑
  allIds: string[]
  size: { w: number; h: number }
  cam: Camera
}

export function CanvasLayer({ allIds, size, cam }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const placements = useCardStore((s) => s.placements)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // High DPI:canvas backing store 用 dpr 倍,style 維持 css px
    const dpr = window.devicePixelRatio || 1
    const targetW = Math.ceil(size.w * dpr)
    const targetH = Math.ceil(size.h * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)

    // 在 screen space 畫:每張遠景卡片轉成螢幕 rect
    // 卡片視覺對齊 .cardbox-card:白底 + 淺灰邊
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#e8e8ed'
    ctx.lineWidth = 1

    for (const id of allIds) {
      const p = placements.get(id)
      if (!p) continue
      const sw = p.width * cam.zoom
      const sh = p.height * cam.zoom
      const sx = p.x * cam.zoom + cam.x
      const sy = p.y * cam.zoom + cam.y
      if (sx + sw < 0 || sy + sh < 0 || sx > size.w || sy > size.h) continue
      ctx.fillRect(sx, sy, sw, sh)
      if (sw > 3 && sh > 3) ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)
    }
  }, [allIds, size.w, size.h, cam.x, cam.y, cam.zoom, placements])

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
      }}
    />
  )
}
