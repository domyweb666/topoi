import { useEffect } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { pushHistory } from '../history/historyStore'
import { screenToWorld } from './Viewport'

// 拖線中的全域 pointermove / pointerup
// 訂閱 fromId 變化作為 effect 的觸發訊號(只有「開始拖 / 結束拖」才會 re-bind)
export function useLinkDraftGlobal(container: HTMLDivElement | null) {
  const draftActive = useLinkDraft((s) => s.fromId !== null)
  useEffect(() => {
    if (!draftActive || !container) return
    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const w = screenToWorld(sx, sy, useCameraStore.getState())
      useLinkDraft.getState().move(w.x, w.y)
    }
    const onUp = (e: PointerEvent) => {
      const fromId = useLinkDraft.getState().end()
      if (!fromId) return
      const targetEl = document.elementFromPoint(e.clientX, e.clientY)
      const cardEl = targetEl instanceof HTMLElement ? targetEl.closest('[data-card]') : null
      const targetId = cardEl?.getAttribute('data-card') ?? null
      if (targetId && targetId !== fromId) {
        // 同一對 from→to 已存在就不重複建(避免 hover handle 多按幾次堆成一堆同方向 link)
        const existing = Array.from(useLinkStore.getState().links.values()).some(
          (l) => l.fromId === fromId && l.toId === targetId,
        )
        if (!existing) {
          const link: Link = {
            id: crypto.randomUUID(),
            fromId,
            toId: targetId,
            type: 'manual',
            createdAt: Date.now(),
          }
          useLinkStore.getState().addLink(link)
          pushHistory({ kind: 'addLink', link })
        }
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [draftActive, container])
}
