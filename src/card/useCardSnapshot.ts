import { useEffect } from 'react'
import { hasFailed, hasSnapshot, setSnapshot } from '../canvas/cardSnapshotCache'
import { enqueueSnap } from '../canvas/snapshotScheduler'

// 2026-05-11 換 modern-screenshot(html-to-image 改進版),解 foreignObject 渲染怪 bug

interface Args {
  cardId: string
  updatedAt: number
  color: string | null
  collapsed: boolean
  isEditing: boolean
  // dimmed 時不拍 — 避免 tagFilter 的 opacity:0.18 烤進快照,
  // 之後 CanvasLayer 會用 globalAlpha 在繪圖時即時套 dim
  dimmed: boolean
  // 卡片設計尺寸,進 snap key 避免 resize 後拉伸舊 snap
  width: number
  height: number
}

// Plan A 快照產生 hook(從 CardView 抽出 — 拆檔遷就 CLAUDE.md 400 行上限)
//
// 觸發條件:非編輯 / 非摺疊 / 非 dimmed / cache 沒有當前 key 的快照 / 該 key 沒失敗過
// dpr 跟著 devicePixelRatio,上限 2(Retina 夠清晰,4x 不爆記憶體)
// 全域 enqueueSnap 節流:50 卡同時 mount 不會 thundering herd
export function useCardSnapshot(args: Args): void {
  const { cardId, updatedAt, color, collapsed, isEditing, dimmed, width, height } = args

  useEffect(() => {
    if (isEditing || collapsed || dimmed) return
    const key = { cardId, updatedAt, color, collapsed, width, height }
    if (hasSnapshot(key)) return
    if (hasFailed(key)) return
    let cancelled = false

    const doSnap = async () => {
      if (cancelled) return
      // 等 web font 載完再拍。Inter / Noto Sans TC 從 Google Fonts 載,
      // 之前 skipFonts:true + 沒等字體 → SVG foreignObject 拿不到 web font 用 fallback,
      // 字寬跟真正 DOM 不一樣,看起來「擠在一起」+ 標題被 truncate。
      // document.fonts.ready 是 Promise,字體都好就立刻 resolve。
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        try {
          await document.fonts.ready
        } catch {
          // 忽略字體載入錯誤,還是繼續嘗試拍
        }
      }
      if (cancelled) return
      // 改抓 .cardbox-card-body(只拍內容區),避開 toolbar / resize handle 等 chrome
      // body 是 flex:1,toolbar 預設 opacity:0,所以 body 高度 ≈ card 全高 → drawImage 用整張卡尺寸不會拉伸
      const root = document.querySelector<HTMLElement>(`[data-card="${cardId}"] .cardbox-card-body`)
      if (!root) return
      try {
        // 用 modern-screenshot(html-to-image 的改進版),處理 SVG foreignObject 渲染品質
        const { domToCanvas } = await import('modern-screenshot')
        if (cancelled) return
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const canvas = await domToCanvas(root, {
          scale: dpr,
          width: root.clientWidth,
          height: root.clientHeight,
          backgroundColor: '#ffffff',
          style: {
            overflow: 'hidden',
          },
        })
        if (cancelled) return
        setSnapshot(key, canvas)
      } catch (err) {
        console.warn('[snapshot] failed for', cardId, err)
      }
    }

    enqueueSnap(doSnap)
    return () => {
      cancelled = true
    }
  }, [cardId, updatedAt, color, collapsed, isEditing, dimmed, width, height])
}
