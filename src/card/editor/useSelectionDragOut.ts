import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Range, Transforms } from 'slate'
import type { Descendant } from 'slate'
import { slateToMd } from '../markdown'
import { useEditingStore } from '../../store/editingStore'
import { useCardStore } from '../../store/cardStore'
import { useCameraStore } from '../../store/cameraStore'
import { screenToWorld } from '../../canvas/Viewport'
import { pushHistory } from '../../history/historyStore'
import { spawnCardFromText } from './dragOutCard'

// Task 4:抓 BubbleMenu 左側的 6 點把手往卡片外拖 → 把選取文字複製成新卡。
//
// 對齊 Heptabase:框選 → 出現把手 → 拖出卡片邊界放開 → 生成新卡並自動連線。
// 放回原卡範圍內 = 取消(等於沒拖)。互動用 window 級 pointermove/up(把手在
// body portal 上,拖到畫布上不會誤觸 canvas 的框選;同 blockDnd 的作法)。

// 新卡預設尺寸(對齊畫布其他新卡的寬度,高度給短片段一個輕一點的起始值)
const NEW_CARD_W = 480
const NEW_CARD_H = 220

function ghostText(md: string): string {
  const line = md.split('\n').find((l) => l.trim().length > 0)?.trim() ?? md.trim()
  return line.length > 60 ? line.slice(0, 60) + '…' : line
}

function makeGhost(text: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'cardbox-selection-drag-ghost'
  el.textContent = text
  document.body.appendChild(el)
  return el
}

function positionGhost(el: HTMLElement, clientX: number, clientY: number): void {
  el.style.left = `${clientX + 12}px`
  el.style.top = `${clientY + 12}px`
}

export function useSelectionDragOut(editor: Editor) {
  const onGripPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      e.preventDefault()
      e.stopPropagation()

      const sel = editor.selection
      if (!sel || Range.isCollapsed(sel)) return
      const md = slateToMd(Editor.fragment(editor, sel)).trim()
      if (!md) return
      const srcId = useEditingStore.getState().editingCardId
      if (!srcId) return

      const ghost = makeGhost(ghostText(md))
      positionGhost(ghost, e.clientX, e.clientY)

      const onMove = (ev: PointerEvent) => {
        positionGhost(ghost, ev.clientX, ev.clientY)
      }

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        ghost.remove()
        finishDragOut(editor, sel, md, srcId, ev.clientX, ev.clientY)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [editor],
  )

  return { onGripPointerDown }
}

function finishDragOut(
  editor: Editor,
  range: Range,
  md: string,
  srcId: string,
  clientX: number,
  clientY: number,
): void {
  // 放在原卡範圍內 → 視為取消(沒拖出去),不剪不建
  const srcEl = document.querySelector<HTMLElement>(`[data-card="${srcId}"]`)
  if (srcEl) {
    const r = srcEl.getBoundingClientRect()
    const inside =
      clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom
    if (inside) return
  }

  const canvas = document.querySelector<HTMLElement>('.cardbox-canvas')
  if (!canvas) return
  const cr = canvas.getBoundingClientRect()
  const cam = useCameraStore.getState()
  const w = screenToWorld(clientX - cr.left, clientY - cr.top, cam)

  // 剪下:先記剪下前的 md,從來源編輯器刪掉選取範圍,再算剪下後的 md 並寫回 store
  const beforeMd = slateToMd(editor.children as Descendant[])
  Transforms.delete(editor, { at: range })
  const afterMd = slateToMd(editor.children as Descendant[])
  useCardStore.getState().updateMd(srcId, afterMd)

  // 放開的位置當新卡中心,建卡 + 連線
  const { card, placement, link } = spawnCardFromText({
    md,
    sourceCardId: srcId,
    x: w.x - NEW_CARD_W / 2,
    y: w.y - NEW_CARD_H / 2,
    width: NEW_CARD_W,
    height: NEW_CARD_H,
  })

  pushHistory({ kind: 'dragOutCut', sourceId: srcId, beforeMd, afterMd, card, placement, link })

  // 退出編輯 → Ctrl+Z 才會走全域 history(編輯器內 Ctrl+Z 被 Slate 攔)。
  // 但退出「延到下一個 task」:剛才的 Transforms.delete 會讓 CardEditor 排一次
  // setValue,它的 valueRef 要等 re-render 才更新到剪下後的內容。若同一個 tick 就
  // setEditing(null),CardEditor 會直接卸載、來不及 re-render,卸載時的 flush 就用
  // 「剪下前」的舊 valueRef 把 md 覆寫回去 → 看起來像沒剪(只複製)。
  // setTimeout 0 讓 React 先 flush 那次 re-render(valueRef 同步成剪下後),再退出編輯。
  setTimeout(() => useEditingStore.getState().setEditing(null), 0)
}
