import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { isMac } from '../app/platform'
import type { CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { computeSnap, type Box } from '../canvas/snap'
import { useSnapStore } from '../store/snapStore'
import { queryBounds } from '../store/spatialIndex'
import { pushHistory } from '../history/historyStore'
import { setSnapDragBusy } from '../canvas/snapshotScheduler'
import { roundPlacements } from './roundPlacements'
import { flushNudgeHistory } from '../canvas/nudgeSelection'
import { startEdgeAutoPan, type EdgeAutoPan } from '../canvas/edgeAutoPan'
import { useSectionStore } from '../section/sectionStore'
import { sectionAtPoint, useDropTarget } from '../section/dropTargetStore'

// 從 CardView 抽出 — 遷就 CLAUDE.md 400 行上限。
// 2026-11-01 第三批:拖到邊緣自動平移(B2)、拖進群組時框框亮(C3)、多選拖曳也吸附(C4)

const DRAG_THRESHOLD = 4

interface DragState {
  pointerId: number
  startX: number
  startY: number
  moved: boolean
  // 點擊起於 toolbar(拖曳把手)→ 放開時維持「選取」,不進編輯
  fromToolbar: boolean
  ids: string[]
  // 單卡:這張卡的起點;多卡:整組外包框的起點(吸附把整組當一個框)
  startBox: Box
  // 被抓那張卡的起點(多卡時算「放開會進哪個群組」用它的中心)
  grabbedStart: { x: number; y: number }
  startPositions: { id: string; x: number; y: number }[]
  // 多卡:目前已經套到整組身上的位移(從起點算),每幀只補差額
  appliedDx: number
  appliedDy: number
  // 邊緣自動平移累積推了幾個螢幕 px:游標沒動但世界動了,卡片要跟著補
  panDx: number
  panDy: number
  autoPan: EdgeAutoPan | null
  // rAF 合併:pointermove 只記錄最新座標,rAF callback 真正套用
  // 之前每次 pointermove 都會跑 queryBounds + computeSnap + movePlacement,
  // 在 zoom < 0.5 + 大量 DOM 卡時造成嚴重頓挫
  pendingX: number
  pendingY: number
  rafId: number | null
  // 鄰居快照:drag 期間其他卡不動,只查一次(自動平移時視口會動,查的範圍放寬一些)
  others: Box[] | null
}

interface Args {
  cardId: string
  placement: CardPlacement
  isEditing: boolean
  collapsed: boolean
}

interface Result {
  isDragging: boolean
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void
}

function bboxOf(positions: { id: string; x: number; y: number }[], placements: Map<string, CardPlacement>): Box {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of positions) {
    const p = placements.get(s.id)
    if (!p) continue
    minX = Math.min(minX, s.x)
    minY = Math.min(minY, s.y)
    maxX = Math.max(maxX, s.x + p.width)
    maxY = Math.max(maxY, s.y + p.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function useCardDrag({ cardId, placement, isEditing, collapsed }: Args): Result {
  const dragRef = useRef<DragState | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const fromToolbar = (e.target as HTMLElement | null)?.closest('[data-card-toolbar]') != null
    if (isEditing && !fromToolbar) return

    // 任何 pointer-down 落在這張卡上 → 把它抬到最上層,即使只是點一下沒拖
    // 多選 toggle 也算互動,所以放在 metaKey 分支之前
    useCardZOrderStore.getState().bringToFront(cardId)
    // 方向鍵微移還沒收進 history 的先收掉,免得它那筆晚於這次拖曳入棧、Ctrl+Z 順序顛倒
    flushNudgeHistory()

    // mac 的 Ctrl+click 是系統右鍵(同時會發 contextmenu),讓給右鍵選單,
    // 多選只認 ⌘+click;不讓路會「toggle 多選 + 彈選單」兩件事疊發(2026-07-17)
    if (isMac && e.ctrlKey && !e.metaKey) return

    if (e.metaKey || e.ctrlKey) {
      useSelectionStore.getState().toggle(cardId)
      return
    }

    const editingId = useEditingStore.getState().editingCardId
    if (editingId !== null && editingId !== cardId) {
      useEditingStore.getState().setEditing(null)
    }

    const sel = useSelectionStore.getState().selectedIds
    let ids: string[]
    if (sel.has(cardId)) {
      ids = Array.from(sel)
    } else {
      if (sel.size > 0) useSelectionStore.getState().clear()
      ids = [cardId]
    }

    const placementsNow = useCardStore.getState().placements
    const startPositions = ids
      .map((id) => {
        const p = placementsNow.get(id)
        return p ? { id, x: p.x, y: p.y } : null
      })
      .filter((v): v is { id: string; x: number; y: number } => v !== null)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      fromToolbar,
      ids,
      startBox:
        ids.length > 1
          ? bboxOf(startPositions, placementsNow)
          : { x: placement.x, y: placement.y, width: placement.width, height: placement.height },
      grabbedStart: { x: placement.x, y: placement.y },
      startPositions,
      appliedDx: 0,
      appliedDy: 0,
      panDx: 0,
      panDy: 0,
      autoPan: null,
      pendingX: e.clientX,
      pendingY: e.clientY,
      rafId: null,
      others: null,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  // 鄰居只查一次(其他卡在拖曳期間不變),省掉每幀 R-tree query。自動平移會讓視口移動,
  // 範圍多放兩個視口的緩衝
  const collectOthers = (drag: DragState): Box[] => {
    const placements = useCardStore.getState().placements
    const cam = useCameraStore.getState()
    const padding = 100 / cam.zoom
    const visW = (typeof window !== 'undefined' ? window.innerWidth : 1280) / cam.zoom
    const visH = (typeof window !== 'undefined' ? window.innerHeight : 720) / cam.zoom
    const minX = -cam.x / cam.zoom - padding - visW
    const minY = -cam.y / cam.zoom - padding - visH
    const ids = queryBounds({
      minX,
      minY,
      maxX: minX + visW * 3 + padding * 2,
      maxY: minY + visH * 3 + padding * 2,
    })
    const skip = new Set(drag.ids)
    const others: Box[] = []
    for (const otherId of ids) {
      if (skip.has(otherId)) continue
      const p = placements.get(otherId)
      if (!p) continue
      others.push({ x: p.x, y: p.y, width: p.width, height: p.height })
    }
    return others
  }

  // rAF flush:把最新的 pending 座標套用一次。多次 pointermove 之間如果還沒 flush,
  // 後來的座標直接覆蓋,等於自然丟掉中間幀,fps 不超過螢幕更新率。
  const flushDrag = () => {
    const drag = dragRef.current
    if (!drag) return
    drag.rafId = null
    const cam = useCameraStore.getState()
    const zoom = cam.zoom
    // 相機被自動平移推過的份也算進去:游標在原地、世界往旁邊走,卡片才一直在游標底下
    const totalDx = (drag.pendingX - drag.startX - drag.panDx) / zoom
    const totalDy = (drag.pendingY - drag.startY - drag.panDy) / zoom

    if (drag.others === null) drag.others = collectOthers(drag)
    const threshold = 6 / zoom
    const snap = computeSnap(
      { x: drag.startBox.x + totalDx, y: drag.startBox.y + totalDy, width: drag.startBox.width, height: drag.startBox.height },
      drag.others,
      threshold,
    )
    useSnapStore.getState().setGuides(snap.guides)
    const wantDx = snap.x - drag.startBox.x
    const wantDy = snap.y - drag.startBox.y

    if (drag.ids.length > 1) {
      // 多卡:整組當一個框吸附,算出來的位移套給全組(每幀只補跟上一幀的差額)
      const dx = wantDx - drag.appliedDx
      const dy = wantDy - drag.appliedDy
      if (dx !== 0 || dy !== 0) useCardStore.getState().batchMove(drag.ids, dx, dy)
      drag.appliedDx = wantDx
      drag.appliedDy = wantDy
    } else {
      useCardStore.getState().movePlacement(cardId, snap.x, snap.y)
    }

    // 放開會進哪個群組:看被抓那張卡的中心(跟 sectionGeometry 的歸屬規則一樣)
    const cx = drag.grabbedStart.x + wantDx + placement.width / 2
    const cy = drag.grabbedStart.y + wantDy + placement.height / 2
    useDropTarget.getState().set(sectionAtPoint(cx, cy, useSectionStore.getState().sections))
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    if (!drag.moved) {
      const totalDx = e.clientX - drag.startX
      const totalDy = e.clientY - drag.startY
      if (Math.abs(totalDx) < DRAG_THRESHOLD && Math.abs(totalDy) < DRAG_THRESHOLD) return
      drag.moved = true
      setIsDragging(true)
      // 拖曳期間暫停背景快照生成,別跟 60fps 搶主執行緒
      setSnapDragBusy(true)
      // 全域鎖游標:Pointer capture 只把事件導向被拖的元素,
      // 不會強制 cursor 圖案,游標跑出卡片邊界就掉回箭頭。
      // 改 body 的 cursor + 加 .cardbox-dragging class 統一蓋掉所有元素 cursor。
      document.body.classList.add('cardbox-dragging')
      // 拖到視口邊緣自動平移:相機每推一下,下一幀把卡片補回游標底下
      drag.autoPan = startEdgeAutoPan((dx, dy) => {
        const d = dragRef.current
        if (!d) return
        d.panDx += dx
        d.panDy += dy
        if (d.rafId === null) d.rafId = requestAnimationFrame(flushDrag)
      })
    }
    // 只記錄最新座標,實際 store 更新留給 rAF callback
    drag.pendingX = e.clientX
    drag.pendingY = e.clientY
    drag.autoPan?.update(e.clientX, e.clientY)
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(flushDrag)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    drag.autoPan?.stop()
    // 若還有 pending rAF,先 flush 一次確保最後一格位置生效,再取消後續排程
    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId)
      drag.rafId = null
      if (drag.moved) flushDrag()
    }
    const wasClick = !drag.moved
    const startPositions = drag.startPositions
    dragRef.current = null
    setIsDragging(false)
    setSnapDragBusy(false)
    document.body.classList.remove('cardbox-dragging')
    useSnapStore.getState().clear()
    useDropTarget.getState().set(null)
    if (!wasClick) {
      // 放手才取整(理由見 roundPlacements.ts),history 記的就是取整後的終點
      roundPlacements(drag.ids)
      const placementsNow = useCardStore.getState().placements
      const records = startPositions
        .map((s) => {
          const p = placementsNow.get(s.id)
          if (!p) return null
          if (p.x === s.x && p.y === s.y) return null
          return { id: s.id, fromX: s.x, fromY: s.y, toX: p.x, toY: p.y }
        })
        .filter(
          (v): v is { id: string; fromX: number; fromY: number; toX: number; toY: number } =>
            v !== null,
        )
      if (records.length > 0) pushHistory({ kind: 'movePlacements', cards: records })
    }
    // 單擊 = 直接進編輯,游標落在點擊的字上(2026-07-02 反轉 8802dce 的「單擊選取」,
    // 見 DECISIONS.md)。選取語意保留給:toolbar 把手點擊、collapsed 卡、
    // Ctrl+點(toggle)、框選 — Delete 刪卡路徑因此不受影響。
    if (wasClick) {
      if (drag.fromToolbar || collapsed) {
        // 點卡頂工具列 = 切成「純選取」,即使原本在編輯中也退出編輯。
        // 這樣接著按 Delete 就能刪掉整張卡 —— useCanvasKeyboard 在 editingCardId
        // 非 null 時會把 Delete 放行給 Slate 刪字,所以刪卡前必須先把 editing 收掉。
        useEditingStore.getState().setEditing(null)
        useSelectionStore.getState().set([cardId])
      } else {
        useSelectionStore.getState().clear()
        useEditingStore.getState().setEditing(cardId, { x: e.clientX, y: e.clientY })
      }
    }
  }

  return { isDragging, onPointerDown, onPointerMove, onPointerUp }
}
