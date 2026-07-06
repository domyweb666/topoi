import { useEffect } from 'react'
import { hasFailed, hasSnapshot, setSnapshot } from '../canvas/cardSnapshotCache'
import { enqueueSnap } from '../canvas/snapshotScheduler'
import { snapshotsWanted } from '../canvas/snapshotPolicy'

// 2026-05-11 換 modern-screenshot(html-to-image 改進版),解 foreignObject 渲染怪 bug

// 快照拍攝 dpr。詳見下方 doSnap 內註解:快照只服務 medium tier(zoom < 0.5),
// dpr 1 即足夠,故不跟 devicePixelRatio。
const SNAPSHOT_DPR = 1

// 內容變動後,延遲這麼久才排快照(2026-07-06)。
// 單張 domToCanvas 是 100~700ms 的主執行緒大塊工作;內容一改就立刻拍會卡住互動
// (多米回報:加 tag 很 lag —— 加 tag 改了 md → updatedAt 跳動 → 立刻重拍)。
// 快照只在縮小(medium tier)才畫得出來,晚幾百 ms 生成完全無感;期間又有變動就重計時。
const SNAPSHOT_DEBOUNCE_MS = 600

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
  // A(zoom 閘門):zoom 夠低、接近中景才烤(高 zoom 不顯示快照,烤了純浪費 + 卡頓)
  zoomActive: boolean
}

// Plan A 快照產生 hook(從 CardView 抽出 — 拆檔遷就 CLAUDE.md 400 行上限)
//
// 觸發條件:非編輯 / 非摺疊 / 非 dimmed / cache 沒有當前 key 的快照 / 該 key 沒失敗過
// dpr 固定 SNAPSHOT_DPR(=1):快照只在 medium tier 縮小狀態顯示,dpr 1 已足夠(見 doSnap 註解)
// 全域 enqueueSnap 節流:50 卡同時 mount 不會 thundering herd
export function useCardSnapshot(args: Args): void {
  const { cardId, updatedAt, color, collapsed, isEditing, dimmed, width, height, zoomActive } = args

  useEffect(() => {
    if (isEditing || collapsed || dimmed) return
    // A:高 zoom 不烤(不顯示快照);B:卡片少一律不烤(即時畫就順)。多米幾十張 → 永不烤 → 零 lag
    if (!zoomActive) return
    if (!snapshotsWanted()) return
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
        // 快照只在 medium tier(0.2 ≤ zoom < 0.5,見 CanvasLayer 的 tierIsContent)被畫出來,
        // zoom ≥ 0.5 是 DOM 蓋上去、zoom < 0.2 純白塊,快照永遠不出場。
        // 螢幕實際需要的解析度 = p.width × zoom × deviceDpr < p.width × 0.5 × 2 = p.width,
        // 所以 dpr=1(snapshot 像素 = p.width × 1)在任何顯示器都剛好夠;原本 dpr 2
        // 等於存了 4 倍永遠用不到的像素(280MB 記憶體上限 / 磁碟 PNG 直接砍 4 倍)。
        // 不是「隨當下 zoom 動態調」— 快照烤一次給所有 medium zoom 共用,所以是固定低 dpr。
        const dpr = SNAPSHOT_DPR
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

    // 延遲排程:內容剛變(如加 tag)不立刻拍,等 600ms 沒再變動才排。
    // 期間 deps 又變 → 這個 effect 重跑、cleanup 清掉舊 timer → 自動重計時。
    const timer = window.setTimeout(() => {
      if (!cancelled) enqueueSnap(doSnap)
    }, SNAPSHOT_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [cardId, updatedAt, color, collapsed, isEditing, dimmed, width, height, zoomActive])
}
