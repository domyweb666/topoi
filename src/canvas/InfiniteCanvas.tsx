import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { CardView } from '../card/CardView'
import { SectionRenderer } from '../section/SectionRenderer'
import { SnapGuides } from './SnapGuides'
import { LinkRenderer } from '../link/LinkRenderer'
import { CanvasLayer } from './CanvasLayer'
import { getVisibleBounds, screenToWorld } from './Viewport'
import { useGestures } from './useGestures'
import { useCanvasContextMenu } from './canvasContextMenuStore'
import { useSelectionStore } from '../store/selectionStore'
import { useCardContextMenu } from '../card/cardContextMenuStore'
import { useSectionStore } from '../section/sectionStore'
import { useSectionContextMenu } from '../section/sectionContextMenuStore'
import { LIBRARY_DRAG_MIME, readDraggedIds, gridDropPositions } from '../library/dragToCanvas'
import { useCanvasKeyboard } from './useCanvasKeyboard'
import { useLinkDraftGlobal } from './useLinkDraftGlobal'
import { useCanvasTierPointer } from './useCanvasTierPointer'
import { useBoxSelect } from './useBoxSelect'
import { useFoveaIds } from './useFoveaIds'
import { useVisibleIds } from './useVisibleIds'
import { useSnapshotProgressStore } from './snapshotProgressStore'
import { recordCardCount, getCanvasDrawMs, snapshotsWanted } from './snapshotPolicy'

// 右側 sidebar 寬度,開啟時要從可見邊界扣掉這麼多 px
// 為什麼在這裡 hardcode 而不從 RightSidebar export:避免 InfiniteCanvas → app/ 的反向依賴
const SIDEBAR_WIDTH = 320

// 預設新卡尺寸:對齊 Heptabase 視覺寬度(2026-05-10 多米敲定)
// 之前 240×140 太窄,中文一行只塞 ~12 字;Heptabase ~28 字 → 寬度抓 480
// 從卡片庫拖卡到白板時的預設尺寸(建卡改走右鍵選單,不再有雙擊建卡)
const NEW_CARD_WIDTH = 480
const NEW_CARD_HEIGHT = 320

// 視口虛擬化:只渲染視口內的卡片(CLAUDE.md §3.1 鐵則)
// 平移縮放走 CSS transform,不每張卡重算 left/top
export function InfiniteCanvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  const cam = useCameraStore()
  // 只訂閱 cards.size(HUD 用),避免 cards Map ref 變動觸發整棵子樹 re-render。
  // 卡片本體交給 CardView 內部自己 selector
  const cardsCount = useCardStore((s) => s.cards.size)
  // 不訂閱 placements:movePlacement 觸發的整個 Map ref 變動會把 InfiniteCanvas
  // 整棵子樹拉去 re-render;改用 useVisibleIds(下方)做結構性比較,只有 id 集合
  // 真的變才更新

  // snapshot 進度同步:total = 卡片總數
  const progressTotal = useSnapshotProgressStore((s) => s.total)
  const progressDone = useSnapshotProgressStore((s) => s.done)
  useEffect(() => {
    useSnapshotProgressStore.getState().setTotal(cardsCount)
    recordCardCount(cardsCount)
  }, [cardsCount])

  // HUD 用的 draw-ms 儀表:每 500ms 抓一次(不進渲染熱路徑)
  const [drawMs, setDrawMs] = useState(0)
  useEffect(() => {
    const h = window.setInterval(() => setDrawMs(getCanvasDrawMs()), 500)
    return () => window.clearInterval(h)
  }, [])

  useLayoutEffect(() => {
    if (containerRef.current) setContainer(containerRef.current)
  }, [])

  const isPanning = useGestures(container)
  useCanvasKeyboard()
  useLinkDraftGlobal(container)
  // 遠景(Canvas tier)拖卡 / 拉線:capture 階段搶在 box-select 前接管命中遠景卡的手勢;
  // 回傳的 hover 狀態把游標換成 grab,提示遠景色塊卡「可拖、可 Alt 拉線」
  const isOverFarCard = useCanvasTierPointer(container)
  const { boxRect, onPointerDownEmpty, onContainerPointerMove, onContainerPointerUp } =
    useBoxSelect()

  // 清晰度策略:
  //   1. zoom ~= 1 時:跳過 scale,只 translate 並把 cam.x/y round 到整數像素
  //      → 卡片螢幕座標落在整數像素 → 文字絕對銳利(編輯狀態最常用)
  //   2. animating(任何 zoom 平移/縮放中)→ willChange: transform 開 GPU layer 保流暢
  //      閒置 200ms → 拿掉 willChange,瀏覽器重新光柵化 → 銳利
  //   修正(2026-05-11):之前 zoom=1 時永遠關 willChange,平移會 CPU repaint = lag。
  //   現在 zoom=1 也在 animating 期間開 GPU layer,只是靜止時拿掉,不影響銳利度。
  const ZOOM_EPSILON = 0.001
  const isUnitZoom = Math.abs(cam.zoom - 1) < ZOOM_EPSILON
  const [animating, setAnimating] = useState(false)
  useEffect(() => {
    // 相機每動一次就重置 200ms 閒置計時,是刻意的「動 → 靜」偵測;
    // animating 只影響 willChange,這裡的同步 setState 不會造成 cascading render
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 刻意:相機移動偵測,200ms 閒置後關 GPU layer
    setAnimating(true)
    const t = window.setTimeout(() => setAnimating(false), 200)
    return () => window.clearTimeout(t)
  }, [cam.x, cam.y, cam.zoom])

  const worldTransform = isUnitZoom
    ? `translate(${Math.round(cam.x)}px, ${Math.round(cam.y)}px)`
    : `translate(${cam.x}px, ${cam.y}px) scale(${cam.zoom})`
  const worldWillChange = animating ? 'transform' : 'auto'
  const dotGrid = dotGridStyle(cam.x, cam.y, cam.zoom)

  // 監聽 container 尺寸變化
  useEffect(() => {
    if (!container) return
    const ro = new ResizeObserver(() => {
      setSize({ w: container.clientWidth, h: container.clientHeight })
    })
    ro.observe(container)
    // 初次同步量測:RO 的 initial callback 是非同步的,等它會多一幀 size=0 空白
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 刻意:mount 後立即量 DOM 尺寸
    setSize({ w: container.clientWidth, h: container.clientHeight })
    return () => ro.disconnect()
  }, [container])

  // 右鍵空白 = 開啟 Canvas context menu(新卡片 / Section / etc.)
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null
    // 卡片 / link / section 自己有 onContextMenu,不在這裡攔
    if (
      t?.closest('[data-card]') ||
      t?.closest('[data-link]') ||
      t?.closest('[data-section]') ||
      t?.closest('[data-section-label]')
    )
      return
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const w = screenToWorld(sx, sy, cam)
    // 點落在某個 section 範圍內 → 開 SectionContextMenu(空白 body 因 pointerEvents:none
    // 事件會穿到這裡;要在這層做幾何 hit-test 才能切換成 section 行為)
    const sections = useSectionStore.getState().sections
    let hitId: string | null = null
    sections.forEach((s) => {
      if (hitId) return
      if (w.x >= s.x && w.x <= s.x + s.width && w.y >= s.y && w.y <= s.y + s.height) {
        hitId = s.id
      }
    })
    if (hitId) {
      useSectionContextMenu.getState().show(hitId, e.clientX, e.clientY, w.x, w.y)
      return
    }
    // 有多選(≥2)時,右鍵空白處也視為「要操作選取範圍」→ 直接開選中卡片選單,
    // 用任一選中卡當錨點(對齊使用者直覺:框選完右鍵點哪都出選中選單)。
    // 在 show 之前分流,省掉「canvas 選單先 render 再被 effect 關掉轉開」的
    // 一次無效 render + 跨元件 effect(L10)
    const sel = useSelectionStore.getState().selectedIds
    if (sel.size >= 2) {
      const repId = sel.values().next().value
      if (repId) {
        useCardContextMenu.getState().open(repId, e.clientX, e.clientY)
        return
      }
    }
    useCanvasContextMenu.getState().show(e.clientX, e.clientY, w.x, w.y)
  }

  // 建卡改走右鍵選單(CanvasContextMenu 的「新卡片」),雙擊空白不再建卡,
  // 避免誤觸。雙擊空白現在沒有特殊行為(單擊空白由 box-select 負責清空選取)。

  // 從卡片庫拖卡到白板:dataTransfer 帶 cardId,drop 時補 placement
  // 為什麼用 HTML5 dnd:跨元件傳資料、瀏覽器自動 ghost,比 pointer 簡單
  const onCanvasDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes(LIBRARY_DRAG_MIME)) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }

  const onCanvasDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    const dragged = readDraggedIds(e.dataTransfer)
    if (dragged.length === 0) return
    e.preventDefault()
    // 已經在白板上的濾掉:多選拖曳時這批可能混進剛被放上去的卡
    const store = useCardStore.getState()
    const ids = dragged.filter((id) => store.cards.has(id) && !store.placements.has(id))
    if (ids.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const w = screenToWorld(sx, sy, cam)
    const W = NEW_CARD_WIDTH
    const H = NEW_CARD_HEIGHT
    // 一張就落在游標上;多張排成方陣,整塊以游標為中心
    const spots = gridDropPositions(ids.length, w.x, w.y)
    ids.forEach((id, i) => {
      const spot = spots[i]
      if (!spot) return
      store.addPlacement(id, spot.x, spot.y, W, H)
    })
    // 不推進 history — 拖回庫的反向操作目前還沒設計(留給後續 chunk)
  }

  // 視口內卡片 ID(rbush 查詢,O(log n + k))
  // 兩側 sidebar 開啟時可見寬度都要扣(避免遮在 sidebar 底下的卡也被多渲染)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const leftPanelOpen = useUiStore((s) => s.leftPanelOpen)
  const leftSidebarWidth = useUiStore((s) => s.leftSidebarWidth)
  const aiPanelOpen = useUiStore((s) => s.aiPanelOpen)
  const aiPanelWidth = useUiStore((s) => s.aiPanelWidth)
  const effectiveW = Math.max(
    0,
    size.w
      - (sidebarOpen ? SIDEBAR_WIDTH : 0)
      - (leftPanelOpen ? leftSidebarWidth : 0)
      - (aiPanelOpen ? aiPanelWidth : 0),
  )
  const bounds = effectiveW > 0 ? getVisibleBounds(cam, effectiveW, size.h) : null
  const visibleIds = useVisibleIds(bounds)

  const editingId = useEditingStore((s) => s.editingCardId)
  // 聚焦模式:有卡片正在編輯時,遠景與其他卡片變暗、編輯卡連出的線加亮
  const focusMode = editingId !== null
  const { closeIds, farCount } = useFoveaIds({
    visibleIds,
    cam,
    effectiveW,
    sizeH: size.h,
    editingId,
  })
  // closeIds → Set 給 CanvasLayer 用(in DOM = 不畫 snapshot)
  const domIdsSet = useMemo(() => new Set(closeIds), [closeIds])

  return (
    <div
      ref={containerRef}
      className="cardbox-canvas"
      style={{
        position: 'absolute',
        inset: 0,
        // clip 不是 hidden:hidden 的容器使用者捲不動,但瀏覽器「把游標捲進視野」
        // 捲得動它 —— 編輯一張半截在螢幕外的卡,Slate 一 scrollIntoView 整個容器
        // 就被捲走,左下 HUD、進度條全部位移(多米 2026-09-11 回報)。
        // clip 連程式都捲不動;平移縮放走 transform,不受影響。
        overflow: 'clip',
        cursor: isPanning ? 'grabbing' : isOverFarCard ? 'grab' : 'default',
        touchAction: 'none',
        ...dotGrid,
      }}
      onContextMenu={onContextMenu}
      onPointerDown={onPointerDownEmpty}
      onPointerMove={onContainerPointerMove}
      onPointerUp={onContainerPointerUp}
      onPointerCancel={onContainerPointerUp}
      onDragOver={onCanvasDragOver}
      onDrop={onCanvasDrop}
    >
      <div
        className={'cardbox-world' + (focusMode ? ' is-focus-mode' : '')}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          transform: worldTransform,
          transformOrigin: '0 0',
          willChange: worldWillChange,
        }}
      >
        {/* Section 框框,掛在卡片之下(以 zIndex:-1 後退) */}
        <SectionRenderer />
        {/* SVG 連線跨 tier 全畫(端點是 Canvas tier 也照樣連) */}
        <LinkRenderer visibleCardIds={visibleIds} />
        {/* DOM tier:只渲染近景卡片。CardView 內部自己訂閱 card/placement,
            父層 re-render 不會帶動所有 CardView re-render */}
        {closeIds.map((id) => (
          <CardView key={id} cardId={id} />
        ))}
        {/* 拖曳對齊紅色參考線(僅單卡拖曳時顯示) */}
        <SnapGuides />
      </div>

      {/* LOD:Canvas 把可見卡片畫成色塊。疊在 world 之上(section 填色 / 連線之上),
          遠景卡片色塊才不會被 section 半透明填色染色、也不被連線壓過(多米 2026-07-21)。
          domIds 讓 CanvasLayer 對有 DOM 蓋上去的近景卡完全不畫(透明) → 近景 DOM 卡照常顯示,
          連線收在它下面;pointerEvents:none 所以互動照樣穿透到底下的 world */}
      <CanvasLayer
        allIds={visibleIds}
        domIds={domIdsSet}
        size={size}
        focusMode={focusMode}
      />

      {/* 框選矩形 — 只在 shift+drag 期間顯示 */}
      {boxRect && (
        <div
          className="cardbox-box-select"
          style={{
            position: 'absolute',
            left: boxRect.x,
            top: boxRect.y,
            width: boxRect.w,
            height: boxRect.h,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* snapshotsWanted():卡片數不到快照門檻時預生管線不會跑,done 永遠追不上
          total,不加這個條件進度條會永久掛在畫面上(H3) */}
      {snapshotsWanted() && progressTotal > 0 && progressDone < progressTotal && (
        <div className="cardbox-hud-progress">
          <div>
            預覽快取 {progressDone} / {progressTotal}{' '}
            ({Math.round((progressDone / progressTotal) * 100)}%)
          </div>
          <div className="cardbox-hud-progress-bar">
            <div
              className="cardbox-hud-progress-bar-fill"
              style={{ width: `${(progressDone / progressTotal) * 100}%` }}
            />
          </div>
        </div>
      )}
      <div className="cardbox-hud">
        <span>cards: {cardsCount}</span>
        <span>DOM: {closeIds.length}</span>
        <span>canvas: {farCount}</span>
        <span>zoom: {Math.round(cam.zoom * 100)}%</span>
        <span>draw: {drawMs.toFixed(1)}ms</span>
        <span>snap: {snapshotsWanted() ? 'on' : 'off'}</span>
      </div>
    </div>
  )
}

// 白板點陣底(2026-10-30 對照「藕記 蘋果風設計稿」,多米核准改這個檔)。
// 點跟世界座標對齊:間距 22 世界單位,所以跟著平移縮放一起動,不會像貼在螢幕上。
// 點的半徑固定 1 螢幕 px(Figma 的做法),放大時不會變成一顆顆大圓。
// 縮小到 0.4 以下淡出:間距 < 9px 時點會糊成一片灰,反而是雜訊
const DOT_STEP = 22
const DOT_FADE_FROM = 0.4
const DOT_FADE_TO = 0.65
function dotGridStyle(camX: number, camY: number, zoom: number): CSSProperties {
  const a = Math.min(1, Math.max(0, (zoom - DOT_FADE_FROM) / (DOT_FADE_TO - DOT_FADE_FROM)))
  if (a === 0) return {}
  const step = DOT_STEP * zoom
  return {
    backgroundImage: `radial-gradient(rgba(212, 212, 218, ${a}) 1px, transparent 1.2px)`,
    backgroundSize: `${step}px ${step}px`,
    backgroundPosition: `${camX}px ${camY}px`,
  }
}
