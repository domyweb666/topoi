import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { useCardStore } from '../../store/cardStore'
import { useCameraStore } from '../../store/cameraStore'
import { useEditingStore } from '../../store/editingStore'
import { NOTES_MAX_H, NOTES_MIN_H, sourcePaneHeightOf } from './useEditorAutoFit'

// 第二格與第三格中間那條拖桿(原文標題列;問題模組的標頭也是)。
//
// 白板上的卡(2026-11-01 多米:區塊二、區塊三是分開的):拖它改的是第二格(筆記)的高,
// 第三格不動,卡片跟著長高 / 變矮。高度記在這張卡的 metadata.notesPaneH;拖的過程就寫,
// 不然編輯中的 useEditorAutoFit 會拿舊值把卡高算回去,跟手搶。第三格的高度改由卡片下緣拉(useCardResize)。
//
// 放大編輯(.cardbox-fullscreen,沒有卡高可長):維持原本的意思,拖的是兩格的分界,
// 往上拖第三格變高;只改容器上的 --cb-source-h,放開才寫進 metadata.sourcePaneH。
//
// 「點」跟「拖」擠在同一塊(原文標題列點一下是收合)靠位移門檻來分:指標移動超過 DRAG_SLOP
// 才算拖曳;放開時把 moved 回報給呼叫端,讓它決定要不要吞掉緊跟著的 click。

const DRAG_SLOP = 4

type DragState = {
  y: number
  host: HTMLElement | null
  cardId: string | null
  moved: boolean
  board: boolean
  // 白板卡:起始的第二格高、卡高、縮放;放大編輯:起始的第三格高
  notes0: number
  cardH0: number
  zoom: number
  src0: number
}

const clamp = (n: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, n)))

export function usePaneDrag(enabled: boolean, onRelease?: (moved: boolean) => void) {
  const drag = useRef<DragState | null>(null)
  // 拖曳中標題列保持「滑過」的樣子(線與握把亮著),指標離開列也不閃掉
  const [resizing, setResizing] = useState(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!enabled || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const host = e.currentTarget.closest<HTMLElement>('[data-card], .cardbox-fullscreen')
    const board = host?.dataset.card !== undefined
    const cardId = host?.dataset.card ?? useEditingStore.getState().editingCardId
    const notesEl = host?.querySelector<HTMLElement>(
      '.cardbox-card-editor.is-split > [contenteditable], .is-split-preview > .cardbox-split-notes',
    )
    drag.current = {
      y: e.clientY,
      host,
      cardId,
      moved: false,
      board,
      notes0: notesEl?.offsetHeight ?? NOTES_MIN_H,
      cardH0: cardId ? (useCardStore.getState().placements.get(cardId)?.height ?? 0) : 0,
      zoom: useCameraStore.getState().zoom,
      src0: cardId ? sourcePaneHeightOf(cardId) : SOURCE_PANE_MIN_H,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      if (Math.abs(e.clientY - d.y) < DRAG_SLOP) return
      d.moved = true
      setResizing(true)
    }
    if (d.board && d.cardId) {
      // 往下拖 = 第二格變高、卡片一起變高;第三格的高不變
      const notes = clamp(d.notes0 + (e.clientY - d.y) / d.zoom, NOTES_MIN_H, NOTES_MAX_H)
      const s = useCardStore.getState()
      const p = s.placements.get(d.cardId)
      s.setMetadata(d.cardId, { notesPaneH: notes })
      if (p) s.resizePlacement(d.cardId, p.width, Math.round(d.cardH0 + notes - d.notes0))
      return
    }
    // 放大編輯:往上拖 = 第三格變高
    const h = clamp(d.src0 + (d.y - e.clientY), SOURCE_PANE_MIN_H, SOURCE_PANE_MAX_H)
    d.host?.style.setProperty('--cb-source-h', `${h}px`)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    setResizing(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // 指標可能已經放開,忽略
    }
    if (!d) return
    onRelease?.(d.moved)
    if (!d.moved || d.board || !d.cardId) return
    const h = clamp(d.src0 + (d.y - e.clientY), SOURCE_PANE_MIN_H, SOURCE_PANE_MAX_H)
    if (h !== d.src0) useCardStore.getState().setMetadata(d.cardId, { sourcePaneH: h })
  }

  return {
    resizing,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
