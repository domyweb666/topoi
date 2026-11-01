import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { applyResize, type ResizeDir } from './resizeHandles'
import { pushHistory } from '../history/historyStore'
import { applyPaneResize, startPaneResize, type PaneResize } from './editor/sourceToggleHeight'

// 從 CardView 抽出 — 遷就 CLAUDE.md 400 行上限。邏輯一字未改。

const MIN_W = 140
const MIN_H = 80
const MAX_W = 1200
// 有第三格的卡不吃這個上限:卡高 = 三格加起來,由格子自己的上下限管(2026-11-01 多米:第三區塊拉到一半就停)
const MAX_H = 1200

interface ResizeState {
  pointerId: number
  dir: ResizeDir
  startClientX: number
  startClientY: number
  startX: number
  startY: number
  startW: number
  startH: number
  // pointerdown 時是否「把 manualHeight 從 false 翻成 true」(M5):
  // 沒真的拖出高度變化就放開 → 還原,避免點一下把手就永久關掉 auto-fit
  touchedManualHeight: boolean
  // 有第三格的卡:拉上下緣時高度算給哪一格(見 sourceToggleHeight.startPaneResize)
  pane: PaneResize
}

interface Result {
  isResizing: boolean
  makeResizeDown: (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => void
  onResizeMove: (e: ReactPointerEvent<HTMLDivElement>) => void
  onResizeUp: (e: ReactPointerEvent<HTMLDivElement>) => void
}

export function useCardResize(cardId: string, placement: CardPlacement): Result {
  const resizeRef = useRef<ResizeState | null>(null)
  const [isResizing, setIsResizing] = useState(false)

  const makeResizeDown =
    (dir: ResizeDir) => (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      useCardZOrderStore.getState().bringToFront(cardId)
      // 拉到含上下方向 = 使用者主動決定高度 → 標記手動,讓 auto-fit 讓位、卡片記住這高度。
      // 純左右(e/w)只調寬度,不影響「高度自動貼合」的預設。
      // 必須在 pointerdown 就標(不能等 pointerup):拖曳期間 useEditorAutoFit 的
      // ResizeObserver 會跟使用者搶高度。沒真的改到高度就放開時,onResizeUp 會還原(M5)
      const wasManual =
        useCardStore.getState().cards.get(cardId)?.metadata.manualHeight === true
      const touchedManualHeight = (dir.includes('n') || dir.includes('s')) && !wasManual
      if (touchedManualHeight) {
        useCardStore.getState().setMetadata(cardId, { manualHeight: true })
      }
      resizeRef.current = {
        pointerId: e.pointerId,
        dir,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: placement.x,
        startY: placement.y,
        startW: placement.width,
        startH: placement.height,
        touchedManualHeight,
        pane: startPaneResize(cardId, dir),
      }
      setIsResizing(true)
    }

  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r || r.pointerId !== e.pointerId) return
    const zoom = useCameraStore.getState().zoom
    const dx = (e.clientX - r.startClientX) / zoom
    let dy = (e.clientY - r.startClientY) / zoom
    if (r.pane) {
      // 先讓格子改高(含上下限),卡高再照格子實際變的量走:卡高永遠 = 三格加起來
      const south = r.dir.includes('s')
      const grown = applyPaneResize(cardId, r.pane, south ? dy : -dy)
      dy = south ? grown : -grown
    }
    const next = applyResize(
      { x: r.startX, y: r.startY, width: r.startW, height: r.startH },
      r.dir,
      dx,
      dy,
      { minW: MIN_W, minH: MIN_H, maxW: MAX_W, maxH: r.pane ? Infinity : MAX_H },
    )
    useCardStore.getState().setPlacementBox(cardId, next.x, next.y, next.width, next.height)
  }

  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    resizeRef.current = null
    setIsResizing(false)
    // 真的拉過才取整(理由見 roundPlacements.ts):點一下就放開的不動,
    // 不然舊資料裡本來就是小數的卡會被當成「改過高度」而永久關掉自動貼合
    const cur = useCardStore.getState().placements.get(cardId)
    if (
      cur &&
      (cur.x !== r.startX || cur.y !== r.startY || cur.width !== r.startW || cur.height !== r.startH)
    ) {
      const rx = Math.round(cur.x)
      const ry = Math.round(cur.y)
      const rw = Math.round(cur.width)
      const rh = Math.round(cur.height)
      if (rx !== cur.x || ry !== cur.y || rw !== cur.width || rh !== cur.height) {
        useCardStore.getState().setPlacementBox(cardId, rx, ry, rw, rh)
      }
    }
    const after = useCardStore.getState().placements.get(cardId)
    const heightChanged = !!after && after.height !== r.startH
    // 按住上下把手但沒真的改高度(點一下就放開):還原 manualHeight,
    // 不讓一次誤觸永久關掉「高度自動貼合」(M5)
    if (r.touchedManualHeight && !heightChanged) {
      useCardStore.getState().setMetadata(cardId, { manualHeight: false })
    }
    if (
      after &&
      (after.x !== r.startX ||
        after.y !== r.startY ||
        after.width !== r.startW ||
        after.height !== r.startH)
    ) {
      pushHistory({
        kind: 'resizeCard',
        id: cardId,
        before: { x: r.startX, y: r.startY, width: r.startW, height: r.startH },
        after: { x: after.x, y: after.y, width: after.width, height: after.height },
        // 這次拖曳把 manualHeight 翻成 true → 記進 history,undo 連同尺寸一起還原
        ...(r.touchedManualHeight && heightChanged
          ? { beforeManualHeight: false, afterManualHeight: true }
          : {}),
      })
    }
  }

  return { isResizing, makeResizeDown, onResizeMove, onResizeUp }
}
