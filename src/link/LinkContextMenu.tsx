import { useEffect, useRef } from 'react'
import { reverseLink, useLinkContextMenu } from './linkContextMenuStore'
import { useLinkStore } from './linkStore'
import { useLinkSelection } from './linkSelection'
import { useSelectionStore } from '../store/selectionStore'
import { useEditingStore } from '../store/editingStore'
import { pushHistory } from '../history/historyStore'

// 連線右鍵選單(2026-11-01 D6):刪除、反轉方向、選取兩端的卡。
// 樣式沿用白板右鍵選單那套(.cardbox-canvas-menu)。
const MENU_W = 180
const MENU_H = 120

export function LinkContextMenu() {
  const linkId = useLinkContextMenu((s) => s.linkId)
  const screenX = useLinkContextMenu((s) => s.screenX)
  const screenY = useLinkContextMenu((s) => s.screenY)
  const close = useLinkContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!linkId) return
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onOutside, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [linkId, close])

  if (!linkId) return null
  const link = useLinkStore.getState().links.get(linkId)
  if (!link) return null
  // [[卡片]] 引用生出來的線是從內文算出來的,反轉沒有意義(下次同步又變回來)
  const isWikilink = link.type === 'wikilink'

  const remove = () => {
    close()
    useLinkStore.getState().removeLink(link.id)
    useLinkSelection.getState().select(null)
    pushHistory({ kind: 'removeLink', link })
  }
  const reverse = () => {
    close()
    const after = reverseLink(link)
    useLinkStore.getState().removeLink(link.id)
    useLinkStore.getState().addLink(after)
    pushHistory({ kind: 'reverseLink', before: link, after })
  }
  const selectEnds = () => {
    close()
    // section 端點不是卡,選不了
    const ids: string[] = []
    if (link.fromKind !== 'section') ids.push(link.fromId)
    if (link.toKind !== 'section') ids.push(link.toId)
    useEditingStore.getState().setEditing(null)
    useLinkSelection.getState().select(null)
    useSelectionStore.getState().set(ids)
  }

  const safeX = Math.min(screenX, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(screenY, window.innerHeight - MENU_H - 8)
  const origin = `${safeY < screenY ? 'bottom' : 'top'} ${safeX < screenX ? 'right' : 'left'}`
  return (
    <div
      ref={ref}
      className="cardbox-canvas-menu cardbox-link-menu"
      style={{ left: safeX, top: safeY, width: MENU_W, transformOrigin: origin }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button type="button" className="cardbox-canvas-menu-item" onClick={remove}>
        <span className="label">刪除連線</span>
        <span className="hint">Del</span>
      </button>
      <button type="button" className="cardbox-canvas-menu-item" onClick={reverse} disabled={isWikilink} title={isWikilink ? '引用產生的連線跟著內文走,不能反轉' : undefined}>
        <span className="label">反轉方向</span>
      </button>
      <button type="button" className="cardbox-canvas-menu-item" onClick={selectEnds}>
        <span className="label">選取兩端的卡</span>
      </button>
    </div>
  )
}
