import { useEffect, useRef } from 'react'
import type { Camera } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { extractTags } from '../card/tags'
import { firstLineTitle } from '../card/firstLineTitle'
import { drawCardContent } from './cardCanvasRenderer'
import { getSnapshot, onSnapshotLoaded } from './cardSnapshotCache'

interface Props {
  // 視口內所有卡片 ID。tier 策略由 zoom 決定(見 draw 函式內部註解)
  allIds: string[]
  // 走 DOM tier 的卡片 ID。CanvasLayer 對這些卡只畫白底邊框,
  // 內容讓上層 DOM 蓋過去 — 不然 medium tier(zoom 0.2-0.5)會在 DOM 卡下面
  // 多畫一層 snapshot,pan 時兩層不同步看起來像有殘影
  domIds: Set<string>
  size: { w: number; h: number }
  cam: Camera
}

// Plan B:自寫 canvas markdown render(取代 html-to-image snap),完整實作見 cardCanvasRenderer.ts
// 不再依賴 snap cache;每 frame 重畫,parse 結果靠 WeakMap 快取
//
// 2026-05-11 重構:
// - 不再訂閱 placements / cards Map(避免 movePlacement 的 Map ref 變動把整個
//   CanvasLayer 拉去 re-render → useEffect 重跑 → 整張 canvas 重畫)
// - 改成內部 rAF 迴圈 + useCardStore.subscribe;store 任何變動只是「排程」一次 rAF,
//   多次 schedule 自動合併 → 拖曳 120Hz pointermove 也只畫 60fps
// - props(allIds/size/cam)變動也只是排程,不直接觸發 useEffect 整段重跑
export function CanvasLayer({ allIds, domIds, size, cam }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tagFilter = useUiStore((s) => s.tagFilter)

  // 把最新 props 鎖進 ref,讓 rAF callback 永遠讀到 fresh 值(不重建 callback)
  const propsRef = useRef({ allIds, domIds, size, cam, tagFilter })
  propsRef.current = { allIds, domIds, size, cam, tagFilter }

  useEffect(() => {
    let rafId: number | null = null

    const draw = () => {
      rafId = null
      const canvas = canvasRef.current
      const { allIds, domIds, size, cam, tagFilter } = propsRef.current
      if (!canvas || size.w === 0) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // store 從 getState 即時拿,不訂閱
      const placements = useCardStore.getState().placements
      const cards = useCardStore.getState().cards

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
        // 摺疊卡的視覺高度是 42px(對齊 CardView 的 COLLAPSED_HEIGHT),不是 placement.height
        // 之前直接 skip 會導致 medium/low tier 看不到摺疊卡 — 2026-05-11 修
        const sw = p.width * cam.zoom
        const sh = (p.collapsed ? 42 : p.height) * cam.zoom
        const sx = p.x * cam.zoom + cam.x
        const sy = p.y * cam.zoom + cam.y
        if (sx + sw < 0 || sy + sh < 0 || sx > size.w || sy > size.h) continue

        // 這卡有 DOM 蓋上去 → CanvasLayer 完全不畫(連白底邊框都不畫)
        // 之前畫白底 → pan 時 canvas rAF 比 DOM CSS transform 慢 1 幀 → 看到白底殘影。
        // DOM 卡本身有 background:#fff + border,canvas 不畫不影響視覺
        if (domIds.has(id)) continue

        const card = cards.get(id)
        const dimmed =
          tagFilter !== null && card !== undefined && !extractTags(card.md).includes(tagFilter)
        if (dimmed) ctx.globalAlpha = 0.18

        ctx.fillStyle = '#ffffff'
        ctx.fillRect(sx, sy, sw, sh)
        if (sw > 3 && sh > 3) ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)

        // 三段 tier 策略:
        // 1. zoom < 0.2 → 純白塊(LOW),省 CPU 不畫文字
        // 2. zoom ≥ 0.5 且這卡走 DOM → 純白塊(content 由 DOM 蓋上去)
        // 3. zoom ≥ 0.5 但這卡不在 domIds(視口外 / cap 外)→ 純白塊
        //    → 等同於「zoom ≥ 0.5 一律只畫白塊」,DOM 負責 content
        // 4. 0.2 ≤ zoom < 0.5 → snapshot / markdown render(medium tier)
        if (cam.zoom < 0.2 || cam.zoom >= 0.5) {
          if (dimmed) ctx.globalAlpha = 1
          continue
        }

        // 摺疊卡專屬畫法:只畫首行標題,不走 snapshot/markdown
        // (snapshot 是展開狀態拍的,塞進 42px 矮框會擠成一團原文,跟 DOM CardView
        // 的摺疊行為不一致)
        if (p.collapsed && card) {
          const fontPx = Math.max(8, Math.min(14, 14 * cam.zoom))
          ctx.fillStyle = '#1a1a1f'
          ctx.font = `${fontPx}px ui-sans-serif, system-ui, -apple-system, sans-serif`
          ctx.textBaseline = 'middle'
          const title = firstLineTitle(card.md) || '(空白卡片)'
          // 用 ctx.save/restore 包 clip,避免標題溢出卡片邊界
          ctx.save()
          ctx.beginPath()
          ctx.rect(sx + 4, sy, sw - 8, sh)
          ctx.clip()
          ctx.fillText(title, sx + 8, sy + sh / 2)
          ctx.restore()
          if (dimmed) ctx.globalAlpha = 1
          continue
        }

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
    }

    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(draw)
    }

    // 初始畫 + cardStore / camera / size / tagFilter 任何變動都重排程
    // 還有「持久層非同步載入完成」事件 — 啟動後第一輪 getSnapshot miss,
    // 背景從 fs/IDB 載 PNG 解 ImageBitmap 進 cache,完成時通知這裡 schedule rAF
    // 把畫面上原本是 markdown fallback 的位置替換成 snapshot
    schedule()
    const unsubCard = useCardStore.subscribe(schedule)
    const unsubSnap = onSnapshotLoaded(schedule)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsubCard()
      unsubSnap()
    }
  }, [allIds, size.w, size.h, cam.x, cam.y, cam.zoom, tagFilter])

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
