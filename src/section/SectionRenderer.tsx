import { useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from './sectionStore'
import { SectionEditor } from './SectionEditor'
import { getVisibleBounds } from '../canvas/Viewport'
import { applyResize, cursorFor, type ResizeDir } from '../card/resizeHandles'
import { pushHistory } from '../history/historyStore'

// 視口內 section 過濾(sections 數量少,直接掃 + bbox 相交即可,不用 rbush)
// 跟 InfiniteCanvas 的 paddingPx 對齊,避免邊緣彈跳
const PAD = 200
const DRAG_THRESHOLD = 4

// SectionRenderer 掛在 .cardbox-world 內、卡片之**下**
// 注意:它跟卡片同 transform context,直接用世界座標 left/top
export function SectionRenderer() {
  const sections = useSectionStore((s) => s.sections)
  const cam = useCameraStore()

  const [editingId, setEditingId] = useState<string | null>(null)

  // 算螢幕視窗對應的世界邊界,過濾掉視口外的 section
  // 視窗大小變化頻率低,直接用 window.innerWidth/Height(畫布鋪滿視窗)
  const visible = useMemo(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280
    const h = typeof window !== 'undefined' ? window.innerHeight : 720
    const b = getVisibleBounds(cam, w, h, PAD)
    const out: { id: string; x: number; y: number; width: number; height: number; label: string; color: string }[] = []
    sections.forEach((s) => {
      const sx2 = s.x + s.width
      const sy2 = s.y + s.height
      if (sx2 < b.minX || s.x > b.maxX || sy2 < b.minY || s.y > b.maxY) return
      out.push({ id: s.id, x: s.x, y: s.y, width: s.width, height: s.height, label: s.label, color: s.color })
    })
    return out
  }, [sections, cam.x, cam.y, cam.zoom])

  return (
    <>
      {visible.map((s) => (
        <SectionFrame key={s.id} section={s} onLabelDoubleClick={() => setEditingId(s.id)} />
      ))}
      {editingId !== null && (
        <SectionEditor
          sectionId={editingId}
          onClose={() => setEditingId(null)}
        />
      )}
    </>
  )
}

// 單一 section 框 + 左上 label。pointerdown 拖 → moveSection
// 為什麼用 window-level 監聽而非 setPointerCapture:
// 在 React 19 + Chromium mouse emulation 下,setPointerCapture 後續 move 會掉事件
// (LinkDraft 那段也是用 window listener,參考 InfiniteCanvas)
function SectionFrame({
  section,
  onLabelDoubleClick,
}: {
  section: { id: string; x: number; y: number; width: number; height: number; label: string; color: string }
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
  const MIN_W = 120
  const MIN_H = 80
  const MAX_WH = 5000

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
      const zoom = useCameraStore.getState().zoom
      const dx = (e.clientX - d.lastClientX) / zoom
      const dy = (e.clientY - d.lastClientY) / zoom
      d.lastClientX = e.clientX
      d.lastClientY = e.clientY
      totalDx += dx
      totalDy += dy
      useSectionStore.getState().shiftSection(section.id, dx, dy)
      if (insideIds.length > 0) {
        useCardStore.getState().batchMove(insideIds, dx, dy)
      }
    }
    const onUp = () => {
      const d = dragRef.current
      if (!d) return
      window.removeEventListener('pointermove', d.onMove)
      window.removeEventListener('pointerup', d.onUp)
      window.removeEventListener('pointercancel', d.onUp)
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

  // 右鍵 label 區 = 開 SectionEditor;在框框身體右鍵不攔截(讓使用者照常用瀏覽器選單,
  // 雖然空白白板沒有預設右鍵選單,簡化處理:整個框右鍵都進編輯器)
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    onLabelDoubleClick()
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
        outline: `2px solid ${section.color}`,
        outlineOffset: 0,
        background: hexWithAlpha(section.color, 0.06),
        borderRadius: 12,
        // 不接收 pointer event,讓中央能穿透到底下卡片;邊框 / label 由子元素接
        pointerEvents: 'none',
        zIndex: -1,
        opacity: isDragging ? 0.85 : 1,
      }}
    >
      {/* 8 向 resize handles(沿邊 + 四角);中央穿透給卡片;移動靠 label */}
      <ResizeHandles onResizeDown={onResizeDown} />
      {/* 左上 label */}
      <div
        data-section-label
        onPointerDown={onPointerDown}
        onDoubleClick={(e) => {
          e.stopPropagation()
          onLabelDoubleClick()
        }}
        onContextMenu={onContextMenu}
        style={{
          position: 'absolute',
          left: 8,
          top: 8,
          padding: '2px 8px',
          background: section.color,
          color: '#ffffff',
          borderRadius: 6,
          fontSize: 12,
          fontWeight: 500,
          maxWidth: section.width - 16,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          cursor: isDragging ? 'grabbing' : 'grab',
          pointerEvents: 'auto',
          userSelect: 'none',
          zIndex: 1,
        }}
      >
        {section.label || '未命名 Section'}
      </div>
    </div>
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
      zIndex: 2,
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
