import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkSelection } from '../link/linkSelection'
import { queryBounds } from '../store/spatialIndex'
import { screenToWorld, worldToScreen } from './Viewport'
import { startEdgeAutoPan, type EdgeAutoPan } from './edgeAutoPan'

export type BoxRect = { x: number; y: number; w: number; h: number } | null

// 左鍵點空白 = 開始框選(像 Heptabase)
// 框選結束時若沒移動(只是點一下)則當作「清空所有狀態」
// 平移走中鍵 / 空白鍵(useGestures 處理)
//
// 2026-11-01(D1 / B2):邊拖邊亮 —— 每幀(rAF 合併)查一次 rbush,集合變了才 set 選取,
// CardView 各自訂閱自己有沒有被選,其他卡不重畫;按著 Shift 開始框選 = 跟原本的選取取聯集。
// 起點記世界座標:拖到視口邊緣自動平移(edgeAutoPan)時相機會動,框要跟著長
const DRAG_MIN_PX = 4

type Box = {
  pointerId: number
  el: HTMLDivElement
  startWX: number
  startWY: number
  // 最新的游標位置(容器座標)
  curX: number
  curY: number
  moved: boolean
  // Shift 框選:加選的基底
  base: string[] | null
  lastIds: string[]
  rafId: number | null
  autoPan: EdgeAutoPan | null
}

function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const s = new Set(a)
  return b.every((id) => s.has(id))
}

export function useBoxSelect() {
  const [boxRect, setBoxRect] = useState<BoxRect>(null)
  const boxRef = useRef<Box | null>(null)

  const flush = () => {
    const b = boxRef.current
    if (!b) return
    b.rafId = null
    const cam = useCameraStore.getState()
    const start = worldToScreen(b.startWX, b.startWY, cam)
    const rect = {
      x: Math.min(start.x, b.curX),
      y: Math.min(start.y, b.curY),
      w: Math.abs(b.curX - start.x),
      h: Math.abs(b.curY - start.y),
    }
    setBoxRect(rect)
    if (rect.w <= DRAG_MIN_PX && rect.h <= DRAG_MIN_PX) return
    const tl = screenToWorld(rect.x, rect.y, cam)
    const br = screenToWorld(rect.x + rect.w, rect.y + rect.h, cam)
    let ids = queryBounds({ minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y })
    if (b.base) ids = Array.from(new Set([...b.base, ...ids]))
    if (sameIds(ids, b.lastIds)) return
    b.lastIds = ids
    useSelectionStore.getState().set(ids)
  }
  const schedule = () => {
    const b = boxRef.current
    if (!b || b.rafId !== null) return
    b.rafId = requestAnimationFrame(flush)
  }

  const onPointerDownEmpty = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // 觸控讓路給 useGestures 的單指平移(觸控筆電沒有中鍵可平移;
    // 框選留給滑鼠 / 觸控板,2026-07-17)
    if (e.pointerType === 'touch') return
    const t = e.target as HTMLElement | null
    // section label / 邊框 hit bar 也要排除,否則拖 section 時框選會搶走 pointer capture
    if (
      t?.closest('[data-card]') ||
      t?.closest('[data-link]') ||
      t?.closest('[data-section]') ||
      t?.closest('[data-section-label]')
    )
      return

    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const w = screenToWorld(sx, sy, useCameraStore.getState())
    const sel = useSelectionStore.getState().selectedIds
    boxRef.current = {
      pointerId: e.pointerId,
      el: e.currentTarget,
      startWX: w.x,
      startWY: w.y,
      curX: sx,
      curY: sy,
      moved: false,
      base: e.shiftKey && sel.size > 0 ? Array.from(sel) : null,
      lastIds: [],
      rafId: null,
      autoPan: null,
    }
    setBoxRect({ x: sx, y: sy, w: 0, h: 0 })
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onContainerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const b = boxRef.current
    if (!b || b.pointerId !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    b.curX = e.clientX - rect.left
    b.curY = e.clientY - rect.top
    if (!b.moved) {
      const start = worldToScreen(b.startWX, b.startWY, useCameraStore.getState())
      if (Math.abs(b.curX - start.x) < DRAG_MIN_PX && Math.abs(b.curY - start.y) < DRAG_MIN_PX) return
      b.moved = true
      // 拖到邊緣自動平移:相機動了之後框的起點(世界座標)在螢幕上跟著跑,下一幀重算
      b.autoPan = startEdgeAutoPan(schedule)
    }
    b.autoPan?.update(e.clientX, e.clientY)
    schedule()
  }

  const onContainerPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const b = boxRef.current
    if (!b) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    b.autoPan?.stop()
    if (b.rafId !== null) {
      cancelAnimationFrame(b.rafId)
      b.rafId = null
    }
    if (b.moved) {
      // 最後一格也算進去,選取已經在拖的過程中即時更新
      flush()
    } else {
      // 沒拖出框 → 視為單純點空白,清狀態
      if (useEditingStore.getState().editingCardId !== null) {
        useEditingStore.getState().setEditing(null)
      }
      if (useLinkSelection.getState().selectedLinkId !== null) {
        useLinkSelection.getState().select(null)
      }
      if (useSelectionStore.getState().selectedIds.size > 0) {
        useSelectionStore.getState().clear()
      }
    }
    boxRef.current = null
    setBoxRect(null)
  }

  return { boxRect, onPointerDownEmpty, onContainerPointerMove, onContainerPointerUp }
}
