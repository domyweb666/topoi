import { useEffect, useLayoutEffect, useRef } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { useLinkStore } from '../link/linkStore'
import { extractCardTags } from '../card/tags'
import { firstLineTitle } from '../card/firstLineTitle'
import { DONE_EDGE, DONE_EDGE_W, DRAFT_BORDER, DRAFT_PAPER, cardBgFill } from '../card/cardColors'
import { noteStatus } from '../card/noteStatus'
import { drawCard } from './cardCanvasNote'
import { WAYFINDING_OFF, drawCardWayfinding } from './cardCanvasWayfinding'
import { CARD_HEADER_H, cardHeaderH } from './cardHeaderH'
import { getSnapshot, onSnapshotLoaded } from './cardSnapshotCache'
import { highTierAt } from './foveaIds'
import { drawLinks } from './linkCanvas'
import { noteCanvasDrawMs } from './snapshotPolicy'

interface Props {
  // 視口內所有卡片 ID。tier 策略由 zoom 決定(見 draw 函式內部註解)
  allIds: string[]
  // 走 DOM tier 的卡片 ID。CanvasLayer 對這些卡只畫白底邊框,
  // 內容讓上層 DOM 蓋過去 — 不然 medium tier(zoom 0.2-0.5)會在 DOM 卡下面
  // 多畫一層 snapshot,pan 時兩層不同步看起來像有殘影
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

    const draw = () => {
      rafId = null
      const canvas = canvasRef.current
      const { allIds, domIds, size, tagFilter } = propsRef.current
      if (!canvas || size.w === 0) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const drawStart = performance.now()

      // store 從 getState 即時拿,不訂閱
      const placements = useCardStore.getState().placements
      const cards = useCardStore.getState().cards
      const cam = useCameraStore.getState()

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

      // 把 cam / size 解到區域變數,迴圈內每次 cam.zoom 是物件存取(便宜但成噸量級會累)
      const camZoom = cam.zoom
      const camX = cam.x
      const camY = cam.y
      const sizeW = size.w
      const sizeH = size.h
      // 找路層(2026-11-01,docs/lod-redesign-2026-11-01.md 第 1 期):zoom 跌破 DOM 門檻後整層 canvas
      // 改畫固定 12px 標題 + 灰線內文(cardCanvasWayfinding),各部件自己看「螢幕上夠不夠大」,
      // 0.2 那條硬邊界只留給舊畫法。舊畫法仍服務 DOM 層裡還沒 mount 的卡(G1):它們下一幀就會變成
      // DOM,canvas 這一幀要長得跟 DOM 一樣。?lodold=1 整層退回舊畫法(量測與對照用)
      const wayfinding = !WAYFINDING_OFF && !highTierAt(camZoom)
      const tierIsContent = wayfinding || camZoom >= 0.2
      // 找路層的連線在這裡畫、先於卡片(DOM 世界裡 SVG 連線也墊在卡片底下);DOM 層由 LinkRenderer 掛 SVG
      if (wayfinding) drawLinks(ctx, allIds, cam, sizeW, sizeH)
      // 原文格的預設高度(沒自己調過的卡用這個),三格版位要算筆記格跟原文格怎麼分
      const sourcePaneH = useUiStore.getState().sourcePaneH
      // 草稿卡的螢幕矩形(x, y, w, h 攤平),迴圈結束後統一補虛線框
      const draftRects: number[] = []
      // 完成卡的螢幕矩形,迴圈後補左側色條(同樣要畫在內容之上,不然被快照蓋掉)
      const doneRects: number[] = []

      const n = allIds.length
      for (let i = 0; i < n; i++) {
        const id = allIds[i]
        const p = placements.get(id)
        if (!p) continue
        // 摺疊卡的視覺高度是 42px(對齊 CardView 的 COLLAPSED_HEIGHT),不是 placement.height
        // 之前直接 skip 會導致 medium/low tier 看不到摺疊卡 — 2026-05-11 修
        const sw = p.width * camZoom
        const sh = (p.collapsed ? 42 : p.height) * camZoom
        const sx = p.x * camZoom + camX
        const sy = p.y * camZoom + camY
        if (sx + sw < 0 || sy + sh < 0 || sx > sizeW || sy > sizeH) continue

        // 這卡有 DOM 蓋上去 → CanvasLayer 完全不畫(連白底邊框都不畫)
        // 之前畫白底 → pan 時 canvas rAF 比 DOM CSS transform 慢 1 幀 → 看到白底殘影。
        // DOM 卡本身有 background:#fff + border,canvas 不畫不影響視覺
        if (domIds.has(id)) continue

        const card = cards.get(id)
        const dimmed =
          tagFilter !== null && card !== undefined && !extractCardTags(card).includes(tagFilter)
        if (dimmed) ctx.globalAlpha = 0.18

        // 卡片底色跟著 metadata.color 走(對齊 DOM 卡的淡染),拉遠到 canvas 層也看得到顏色。
        // 草稿卡(筆記三區沒填滿)紙色灰一點,虛線框留到迴圈後補畫 —— 快照會蓋掉邊線,
        // 現在畫等於白畫;鳥瞰時草稿是空心框、完成的是實心塊,一眼看出哪裡做完了
        const status = card !== undefined ? noteStatus(card.md) : null
        const isDraft = status === 'draft'
        if (status === 'done') doneRects.push(sx, sy, sw, sh)
        ctx.fillStyle =
          isDraft && !card?.metadata.color ? DRAFT_PAPER : cardBgFill(card?.metadata.color)
        ctx.fillRect(sx, sy, sw, sh)
        if (sw > 3 && sh > 3) {
          if (isDraft) draftRects.push(sx, sy, sw, sh)
          else ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)
        }

        // tier 策略:
        // 1. zoom < 0.2 → 純白塊(LOW),省 CPU 不畫文字
        // 2. 這卡走 DOM → 上面已經 continue,canvas 完全不畫
        // 3. 其餘(0.2 以上、沒 DOM 的卡:中景全部、近景排隊中的)→ snapshot / markdown render
        if (!tierIsContent) {
          if (dimmed) ctx.globalAlpha = 1
          continue
        }

        // 摺疊卡專屬畫法:只畫首行標題,不走 snapshot/markdown
        // (snapshot 是展開狀態拍的,塞進 42px 矮框會擠成一團原文,跟 DOM CardView
        // 的摺疊行為不一致)
        if (p.collapsed && card) {
          if (wayfinding) {
            drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), sourcePaneH, dpr, true)
            if (dimmed) ctx.globalAlpha = 1
            continue
          }
          const fontPx = Math.max(8, Math.min(14, 14 * camZoom))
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

        if (wayfinding) {
          // 找路層不貼快照:快照是整張卡的等比縮圖,跟這層要的「標題讀得到」正好相反
          if (card) {
            const paneH = typeof card.metadata.sourcePaneH === 'number' ? card.metadata.sourcePaneH : sourcePaneH
            drawCardWayfinding(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH, dpr, false)
          }
          if (dimmed) ctx.globalAlpha = 1
          continue
        }

        const colorAccent = card?.metadata.color ?? null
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
          // 快照只拍 .cardbox-card-body(不含工具列,一般卡 43px、筆記卡 31px)。畫進「跳過工具列」
          // 的區域,讓內文位置對齊 DOM(工具列空間留白 = 上面已填的卡片底色),同時因為 body 快照
          // 本來就矮那一截,畫進 sh-header 的高度是 1:1 不再被硬撐拉伸(修掉舊的垂直變形)。
          const headerOffset = (card ? cardHeaderH(card) : CARD_HEADER_H) * camZoom
          const bodyH = sh - headerOffset
          if (bodyH > 1) ctx.drawImage(snap, sx, sy + headerOffset, sw, bodyH)
        } else if (card) {
          const paneH = typeof card.metadata.sourcePaneH === 'number' ? card.metadata.sourcePaneH : sourcePaneH
          drawCard(ctx, card, sx, sy, sw, sh, camZoom, cardHeaderH(card), paneH)
        }

        if (dimmed) ctx.globalAlpha = 1
      }

      // 草稿卡的虛線框(在內容之後畫,才不會被快照蓋掉;對齊 DOM 卡的 dashed border)
      if (doneRects.length > 0) {
        ctx.globalAlpha = 1
        ctx.fillStyle = DONE_EDGE
        const w = Math.max(1, DONE_EDGE_W * camZoom)
        for (let k = 0; k < doneRects.length; k += 4) {
          ctx.fillRect(doneRects[k], doneRects[k + 1], w, doneRects[k + 3])
        }
      }
      if (draftRects.length > 0) {
        ctx.globalAlpha = 1
        ctx.strokeStyle = DRAFT_BORDER
        ctx.setLineDash([4, 3])
        for (let k = 0; k < draftRects.length; k += 4) {
          ctx.strokeRect(
            draftRects[k] + 0.5,
            draftRects[k + 1] + 0.5,
            draftRects[k + 2] - 1,
            draftRects[k + 3] - 1,
          )
        }
        ctx.setLineDash([])
        ctx.strokeStyle = '#e8e8ed'
      }

      // 第二輪:替 Canvas tier 的選取卡片畫綠色邊框(DOM tier 由 CardView CSS 處理)
      const selectedIds = useSelectionStore.getState().selectedIds
      if (selectedIds.size > 0) {
        ctx.globalAlpha = 1
        ctx.strokeStyle = '#8b5a71'
        ctx.lineWidth = 2
        selectedIds.forEach((id) => {
          if (domIds.has(id)) return
          const p = placements.get(id)
          if (!p) return
          const sw = p.width * camZoom
          const sh = (p.collapsed ? 42 : p.height) * camZoom
          const sx = p.x * camZoom + camX
          const sy = p.y * camZoom + camY
          if (sx + sw < 0 || sy + sh < 0 || sx > sizeW || sy > sizeH) return
          ctx.strokeRect(sx - 1.5, sy - 1.5, sw + 3, sh + 3)
        })
        ctx.strokeStyle = '#e8e8ed'
        ctx.lineWidth = 1
      }

      // 拉線中游標貼近的找路層卡:畫「放開就連到我」的框(DOM 卡由 CardView 的 outline 畫,對齊它的 3px 外推)
      const draft = useLinkDraft.getState()
      const hoverId = draft.fromId !== null && draft.hoverTargetKind === 'card' ? draft.hoverTargetId : null
      if (hoverId && !domIds.has(hoverId)) {
        const p = placements.get(hoverId)
        if (p) {
          ctx.globalAlpha = 1
          ctx.strokeStyle = '#8b5a71'
          ctx.lineWidth = 3
          const sh = (p.collapsed ? 42 : p.height) * camZoom
          ctx.strokeRect(p.x * camZoom + camX - 3, p.y * camZoom + camY - 3, p.width * camZoom + 6, sh + 6)
          ctx.strokeStyle = '#e8e8ed'
          ctx.lineWidth = 1
        }
      }

      noteCanvasDrawMs(performance.now() - drawStart)
    }

    const schedule = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(draw)
    }
    scheduleRef.current = schedule

    // 初始畫 + cardStore / cameraStore / snapshot 載入完成事件 → 排程 rAF
    // 不依賴 useEffect deps 觸發 — cam 每幀變化會讓 effect 每幀重執行,代價是
    // cancel rAF + 重 subscribe x2,60Hz 累計幾 ms/sec。改成 store subscribe
    // 就能讓 effect 只在 mount/size/tagFilter 變動時重執行
    schedule()
    const unsubCard = useCardStore.subscribe(schedule)
    const unsubCam = useCameraStore.subscribe(schedule)
    const unsubSnap = onSnapshotLoaded(schedule)
    const unsubSelection = useSelectionStore.subscribe(schedule)
    // 找路層的連線 / 角標 / 拉線落點框都畫在這張 canvas 上(第 2 期):連線增刪、選中哪條線、
    // 拉線中的落點、聚焦模式換卡都要重畫。拉線中每個 pointermove 都會排一次,rAF 合併成每幀一次
    const unsubLinks = useLinkStore.subscribe(schedule)
    const unsubLinkSel = useLinkSelection.subscribe(schedule)
    const unsubDraft = useLinkDraft.subscribe(schedule)
    const unsubEditing = useEditingStore.subscribe(schedule)
    return () => {
      scheduleRef.current = null
      if (rafId !== null) cancelAnimationFrame(rafId)
      unsubCard()
      unsubCam()
      unsubSnap()
      unsubSelection()
      unsubLinks()
      unsubLinkSel()
      unsubDraft()
      unsubEditing()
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
