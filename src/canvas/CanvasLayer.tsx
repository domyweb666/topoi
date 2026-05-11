import { useEffect, useRef } from 'react'
import type { Camera } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { extractTags } from '../card/tags'
import { drawCardContent } from './cardCanvasRenderer'
import { getSnapshot } from './cardSnapshotCache'

interface Props {
  // 視口內**所有**卡片 ID(不分 tier)
  // Canvas 永遠把所有可見卡都畫成完整 medium tier(自寫 markdown render),
  // DOM tier 的 80 張會疊在上面變成完整 high tier(可編輯、可互動)
  allIds: string[]
  size: { w: number; h: number }
  cam: Camera
}

// Plan B:自寫 canvas markdown render(取代 html-to-image snap),完整實作見 cardCanvasRenderer.ts
// 不再依賴 snap cache;每 frame 重畫,parse 結果靠 WeakMap 快取
export function CanvasLayer({ allIds, size, cam }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const placements = useCardStore((s) => s.placements)
  const cards = useCardStore((s) => s.cards)
  const tagFilter = useUiStore((s) => s.tagFilter)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const targetW = Math.ceil(size.w * dpr)
    const targetH = Math.ceil(size.h * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)

    ctx.strokeStyle = '#e8e8ed'
    ctx.lineWidth = 1

    for (const id of allIds) {
      const p = placements.get(id)
      if (!p) continue
      if (p.collapsed) continue
      const sw = p.width * cam.zoom
      const sh = p.height * cam.zoom
      const sx = p.x * cam.zoom + cam.x
      const sy = p.y * cam.zoom + cam.y
      if (sx + sw < 0 || sy + sh < 0 || sx > size.w || sy > size.h) continue

      const card = cards.get(id)
      const dimmed =
        tagFilter !== null && card !== undefined && !extractTags(card.md).includes(tagFilter)
      if (dimmed) ctx.globalAlpha = 0.18

      // 1. 白底 + 邊框
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(sx, sy, sw, sh)
      if (sw > 3 && sh > 3) ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)

      // zoom < 0.2 → LOW tier:純白底邊框,不畫內容(CPU 不浪費在看不清的文字)
      if (cam.zoom < 0.2) {
        if (dimmed) ctx.globalAlpha = 1
        continue
      }

      // 2. 優先用 snap(視覺 100% 等於 high tier);沒 snap 才走自寫 canvas markdown render
      const colorAccent = (card?.metadata['color'] as string | undefined) ?? null
      const snap = card
        ? getSnapshot({
            cardId: card.id,
            updatedAt: card.updatedAt,
            color: colorAccent,
            collapsed: false,
            width: p.width,
            height: p.height,
          })
        : null
      if (snap && snap.width > 0 && snap.height > 0) {
        ctx.drawImage(snap, sx, sy, sw, sh)
      } else if (card) {
        drawCardContent(ctx, card, sx, sy, sw, sh, cam.zoom)
      }

      if (dimmed) ctx.globalAlpha = 1
    }
  }, [allIds, size.w, size.h, cam.x, cam.y, cam.zoom, placements, cards, tagFilter])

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
