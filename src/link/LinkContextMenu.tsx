import { useEffect, useRef } from 'react'
import { useLinkContextMenu } from './linkContextMenuStore'
import { useLinkStore } from './linkStore'
import { canReverse, removeLinkAction, reverseLinkAction, selectLinkEnds } from './linkActions'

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
  const isWikilink = !canReverse(link)

  // 動作本體在 linkActions.ts,跟選到連線時的浮動工具列共用
  const remove = () => {
    close()
    removeLinkAction(link)
  }
  const reverse = () => {
    close()
    reverseLinkAction(link)
  }
  const selectEnds = () => {
    close()
    selectLinkEnds(link)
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
