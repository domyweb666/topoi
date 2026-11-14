import { useRef, useState } from 'react'
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from './sectionStore'
import { useSectionContextMenu } from './sectionContextMenuStore'
import { screenToWorld } from '../canvas/Viewport'
import { applyResize, cursorFor, type ResizeDir } from '../card/resizeHandles'
import { SectionHeader } from './SectionHeader'
import { useLinkDraft } from '../link/linkDraft'
import { pushHistory } from '../history/historyStore'
import { useDropTarget } from './dropTargetStore'

// 拖曳前的位移門檻(螢幕 px):小於這距離不算拖曳,避免點一下就漂移
const DRAG_THRESHOLD = 4

export type SectionFrameData = {
  id: string
  x: number
  y: number
  width: number
  height: number
  label: string
  color: string
}

// 單一 section 框 + 框外上方的標題(SectionHeader)。pointerdown 拖 → moveSection
// 為什麼用 window-level 監聽而非 setPointerCapture:
// 在 React 19 + Chromium mouse emulation 下,setPointerCapture 後續 move 會掉事件
// (LinkDraft 那段也是用 window listener,參考 InfiniteCanvas)
export function SectionFrame({
  section,
  onLabelDoubleClick,
}: {
  section: SectionFrameData
  onLabelDoubleClick: () => void
}) {
  const dragRef = useRef<{
    startClientX: number
    startClientY: number
    lastClientX: number
    lastClientY: number
    moved: boolean
    onMove: (e: PointerEvent) => void
    onUp: (e: PointerEvent) => void
  } | null>(null)
  const resizeRef = useRef<{
    dir: ResizeDir
    startClientX: number
    startClientY: number
    startBox: { x: number; y: number; width: number; height: number }
    onMove: (e: PointerEvent) => void
    onUp: (e: PointerEvent) => void
  } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  // 拖線中且游標貼近本框 → 高亮「放開就連到我」(對齊 CardView 的行為)
  const isLinkDropTarget = useLinkDraft((s) => s.hoverTargetId === section.id)
  // 拖卡時中心落在本框 → 邊框換成自己的顏色,「放開就進這個群組」(2026-11-01 C3)
  const isDropTarget = useDropTarget((s) => s.sectionId === section.id)
  // 標題反向縮放要用 zoom。父層每次相機變動都會重建 visible 陣列重繪本元件,
  // 這裡訂 zoom 不會增加 re-render 次數
  const zoom = useCameraStore((s) => s.zoom)
  const MIN_W = 120
  const MIN_H = 80
  // 上限只是防呆(避免一次亂拖拖出天文數字座標),不是設計限制。
  // 原本 5000 太小:一個章節框住幾十張卡就會撞到,橫向拉不開(多米 2026-09-04 回報)。
  // 白板本身無限大,section 也該跟得上;20 萬 px 約等於 400 張卡片並排的寬度。
  const MAX_WH = 200000

  // 從 section 拉線:pointerdown 啟動 link draft(kind=section),
  // 後續由 InfiniteCanvas 的 window listener 接。stopPropagation 避免同時啟動框拖曳
  const onConnectionDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const cx = section.x + section.width / 2
    const cy = section.y + section.height / 2
    useLinkDraft.getState().start(section.id, 'section', cx, cy)
  }

  const beginResize = (dir: ResizeDir, clientX: number, clientY: number) => {
    const onMove = (e: PointerEvent) => {
      const r = resizeRef.current
      if (!r) return
      const zoom = useCameraStore.getState().zoom
      const dx = (e.clientX - r.startClientX) / zoom
      const dy = (e.clientY - r.startClientY) / zoom
      const next = applyResize(r.startBox, r.dir, dx, dy, {
        minW: MIN_W,
        minH: MIN_H,
        maxW: MAX_WH,
        maxH: MAX_WH,
      })
      useSectionStore.getState().resizeSection(section.id, next.x, next.y, next.width, next.height)
    }
    const onUp = () => {
      const r = resizeRef.current
      if (!r) return
      window.removeEventListener('pointermove', r.onMove)
      window.removeEventListener('pointerup', r.onUp)
      window.removeEventListener('pointercancel', r.onUp)
      resizeRef.current = null
      const after = useSectionStore.getState().sections.get(section.id)
      if (
        after &&
        (after.x !== r.startBox.x ||
          after.y !== r.startBox.y ||
          after.width !== r.startBox.width ||
          after.height !== r.startBox.height)
      ) {
        pushHistory({
          kind: 'resizeSection',
          id: section.id,
          before: r.startBox,
          after: { x: after.x, y: after.y, width: after.width, height: after.height },
        })
      }
    }
    resizeRef.current = {
      dir,
      startClientX: clientX,
      startClientY: clientY,
      startBox: { x: section.x, y: section.y, width: section.width, height: section.height },
      onMove,
      onUp,
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onResizeDown = (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    beginResize(dir, e.clientX, e.clientY)
  }

  const beginDrag = (clientX: number, clientY: number) => {
    // 在拖曳開始的當下鎖定「框內卡片」名單,整段拖曳都用這份;
    // 不重算才不會把拖曳中飄進框內的卡也黏走
    const insideIds = useSectionStore.getState().beginMoveSection(section.id)
    let totalDx = 0
    let totalDy = 0
    // rAF 合併(2026-11-01 C5):1000Hz 回報率的滑鼠一秒打一千次 pointermove,以前每次都做兩次
    // store set(shiftSection + batchMove);現在只記最新座標,一幀套一次(對齊 useCardDrag)
    let pendingX = 0
    let pendingY = 0
    let rafId: number | null = null
    const flush = () => {
      rafId = null
      const d = dragRef.current
      if (!d) return
      const zoom = useCameraStore.getState().zoom
      const dx = (pendingX - d.lastClientX) / zoom
      const dy = (pendingY - d.lastClientY) / zoom
      if (dx === 0 && dy === 0) return
      d.lastClientX = pendingX
      d.lastClientY = pendingY
      totalDx += dx
      totalDy += dy
      useSectionStore.getState().shiftSection(section.id, dx, dy)
      if (insideIds.length > 0) {
        useCardStore.getState().batchMove(insideIds, dx, dy)
      }
    }
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      if (!d.moved) {
        const tdx = e.clientX - d.startClientX
        const tdy = e.clientY - d.startClientY
        if (Math.abs(tdx) < DRAG_THRESHOLD && Math.abs(tdy) < DRAG_THRESHOLD) return
        d.moved = true
        setIsDragging(true)
      }
      pendingX = e.clientX
      pendingY = e.clientY
      if (rafId === null) rafId = requestAnimationFrame(flush)
    }
    const onUp = () => {
      const d = dragRef.current
      if (!d) return
      window.removeEventListener('pointermove', d.onMove)
      window.removeEventListener('pointerup', d.onUp)
      window.removeEventListener('pointercancel', d.onUp)
      // 最後一格也要套上
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        flush()
      }
      dragRef.current = null
      setIsDragging(false)
      if (totalDx !== 0 || totalDy !== 0) {
        pushHistory({ kind: 'shiftSection', id: section.id, dx: totalDx, dy: totalDy, cardIds: insideIds })
      }
    }
    dragRef.current = {
      startClientX: clientX,
      startClientY: clientY,
      lastClientX: clientX,
      lastClientY: clientY,
      moved: false,
      onMove,
      onUp,
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    beginDrag(e.clientX, e.clientY)
  }

  // 右鍵 = 在滑鼠位置開 SectionContextMenu(不開置中 modal)
  // 為什麼不直接 onLabelDoubleClick:置中 modal 跟 mouse 距離遠,使用者體驗不好
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const cam = useCameraStore.getState()
    const w = screenToWorld(e.clientX, e.clientY, cam)
    useSectionContextMenu.getState().show(section.id, e.clientX, e.clientY, w.x, w.y)
  }

  // 標題旁「更多」鈕:開同一個選單,位置在按鈕正下方;「在此新增卡片」的落點用群組中心
  const onMoreClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    useSectionContextMenu
      .getState()
      .show(section.id, r.left, r.bottom + 6, section.x + section.width / 2, section.y + section.height / 2)
  }

  // 框身體 = 半透明填色 + 邊框,放在卡片下層(by InfiniteCanvas 渲染順序)
  // pointer-events 只在邊框 + label 接收,中央區域穿透給卡片
  return (
    <div
      data-section={section.id}
      style={{
        position: 'absolute',
        left: section.x,
        top: section.y,
        width: section.width,
        height: section.height,
        // 設計稿的 section 是一片淡色底、沒有實線框(2026-10-29)。保留 1px 淡框:
        // 空的 section 只靠 8% 底色,在淺灰白板上邊界會糊掉
        outline: isLinkDropTarget
          ? '3px solid var(--ap-accent)'
          : isDropTarget
            ? `2px solid ${section.color}`
            : `1px solid ${hexWithAlpha(section.color, 0.3)}`,
        outlineOffset: isLinkDropTarget || isDropTarget ? 2 : 0,
        background: hexWithAlpha(section.color, 0.08),
        borderRadius: 18,
        // 不接收 pointer event,讓中央能穿透到底下卡片;邊框 / label 由子元素接
        pointerEvents: 'none',
        zIndex: -1,
        opacity: isDragging ? 0.85 : 1,
      }}
    >
      {/* 沿四邊的拖曳熱區(中央仍穿透給卡片);resize handles 用更高 zIndex 蓋在邊緣 */}
      <DragStrips onPointerDown={onPointerDown} onContextMenu={onContextMenu} isDragging={isDragging} />
      {/* 8 向 resize handles(沿邊 + 四角);中央穿透給卡片 */}
      <ResizeHandles onResizeDown={onResizeDown} />
      {/* 標題膠囊 + 拉線 handle,掛在框線上方外側(理由見 SectionHeader) */}
      <SectionHeader
        label={section.label}
        color={section.color}
        width={section.width}
        zoom={zoom}
        isDragging={isDragging}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
        onLabelDoubleClick={onLabelDoubleClick}
        onConnectionDown={onConnectionDown}
        onMoreClick={onMoreClick}
      />
    </div>
  )
}

// 沿四邊的拖曳熱區。中央保留穿透,讓卡片照常可點。
// 為什麼不只用 label:label 太小(僅左上角),使用者不直覺。FigJam / Heptabase
// 的 frame 都是「外圈整圈可拖」,這個元件補上這個熟悉的互動。
// 邊緣最外側留給 ResizeHandles(zIndex 更高)抓 resize,strips zIndex 1 才不搶。
const TOP_STRIP = 28
const SIDE_STRIP = 12
function DragStrips({
  onPointerDown,
  onContextMenu,
  isDragging,
}: {
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void
  onContextMenu: (e: ReactMouseEvent<HTMLDivElement>) => void
  isDragging: boolean
}) {
  const base: CSSProperties = {
    position: 'absolute',
    pointerEvents: 'auto',
    background: 'transparent',
    cursor: isDragging ? 'grabbing' : 'grab',
    zIndex: 1,
  }
  return (
    <>
      <div
        style={{ ...base, left: 0, right: 0, top: 0, height: TOP_STRIP }}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
      />
      <div
        style={{ ...base, left: 0, right: 0, bottom: 0, height: SIDE_STRIP }}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
      />
      <div
        style={{ ...base, left: 0, top: TOP_STRIP, bottom: SIDE_STRIP, width: SIDE_STRIP }}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
      />
      <div
        style={{ ...base, right: 0, top: TOP_STRIP, bottom: SIDE_STRIP, width: SIDE_STRIP }}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
      />
    </>
  )
}

// 8 向 resize handles:沿邊 6px、角 12×12,跟卡片用同一套 ResizeDir / cursorFor
function ResizeHandles(props: {
  onResizeDown: (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const dirs: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
  const styleOf = (dir: ResizeDir): CSSProperties => {
    const base: CSSProperties = {
      position: 'absolute',
      pointerEvents: 'auto',
      cursor: cursorFor(dir),
      background: 'transparent',
      zIndex: 3,
    }
    switch (dir) {
      case 'n':
        return { ...base, left: 12, right: 12, top: -3, height: 8 }
      case 's':
        return { ...base, left: 12, right: 12, bottom: -3, height: 8 }
      case 'e':
        return { ...base, top: 12, bottom: 12, right: -3, width: 8 }
      case 'w':
        return { ...base, top: 12, bottom: 12, left: -3, width: 8 }
      case 'nw':
        return { ...base, top: -4, left: -4, width: 16, height: 16 }
      case 'ne':
        return { ...base, top: -4, right: -4, width: 16, height: 16 }
      case 'sw':
        return { ...base, bottom: -4, left: -4, width: 16, height: 16 }
      case 'se':
        return { ...base, bottom: -4, right: -4, width: 16, height: 16 }
    }
  }
  return (
    <>
      {dirs.map((d) => (
        <div key={d} style={styleOf(d)} onPointerDown={props.onResizeDown(d)} />
      ))}
    </>
  )
}

function hexWithAlpha(hex: string, alpha: number): string {
  // 接受 #RRGGBB,轉成 rgba()。其它格式直接吐回原值不爆掉
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const v = m[1]
  const r = parseInt(v.slice(0, 2), 16)
  const g = parseInt(v.slice(2, 4), 16)
  const b = parseInt(v.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
