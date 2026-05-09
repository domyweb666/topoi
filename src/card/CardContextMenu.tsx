import { useEffect, useRef } from 'react'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { pushHistory } from '../history/historyStore'
import {
  exportCardsAsPdf,
  exportCardsAsPng,
  exportSingleCardAsMarkdown,
} from '../persistence/export'
import { useCardContextMenu } from './cardContextMenuStore'
import { useUiStore } from '../store/uiStore'
import { isAiAvailable, AI_UNAVAILABLE_HINT } from '../ai/claudeBridge'

// 單一全域選單(放在 App 裡 mount 一次)
// 點空白 / Esc / 點選項都會關
export function CardContextMenu() {
  const cardId = useCardContextMenu((s) => s.cardId)
  const x = useCardContextMenu((s) => s.x)
  const y = useCardContextMenu((s) => s.y)
  const close = useCardContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!cardId) return
    const onOutside = (e: MouseEvent) => {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    // 用 setTimeout 推到下一輪,避免「打開選單那次的 mouseup」立刻被當成 outside click
    const tid = setTimeout(() => {
      window.addEventListener('mousedown', onOutside)
      window.addEventListener('keydown', onKey)
    }, 0)
    return () => {
      clearTimeout(tid)
      window.removeEventListener('mousedown', onOutside)
      window.removeEventListener('keydown', onKey)
    }
  }, [cardId, close])

  if (!cardId) return null

  const card = useCardStore.getState().cards.get(cardId)
  if (!card) return null

  const safeFire = (fn: () => unknown | Promise<unknown>) => {
    close()
    Promise.resolve()
      .then(fn)
      .catch((err) => {
        console.error('[context menu]', err)
        window.alert('動作失敗,請看 console')
      })
  }

  const onExportPng = () => safeFire(() => exportCardsAsPng([cardId]))
  const onExportPdf = () => safeFire(() => exportCardsAsPdf([cardId]))
  const onExportMd = () => safeFire(() => exportSingleCardAsMarkdown(card))
  const aiOk = isAiAvailable()
  const onAskAi = () => {
    if (!aiOk) return
    close()
    useUiStore.getState().setAskAiCardId(cardId)
  }

  const onDelete = () => {
    const firstLine = card.md.split('\n')[0]?.trim() || '(空白卡)'
    const preview = firstLine.length > 30 ? firstLine.slice(0, 30) + '…' : firstLine
    close()
    if (!window.confirm(`刪除這張卡片?\n${preview}`)) return
    if (useEditingStore.getState().editingCardId === cardId) {
      useEditingStore.getState().setEditing(null)
    }
    const placement = useCardStore.getState().placements.get(cardId)
    const affectedLinks: Link[] = []
    useLinkStore.getState().links.forEach((l) => {
      if (l.fromId === cardId || l.toId === cardId) affectedLinks.push(l)
    })
    useLinkStore.getState().removeLinksForCard(cardId)
    useCardStore.getState().removeCard(cardId)
    if (placement) {
      pushHistory({ kind: 'removeCard', card, placement, affectedLinks })
    }
  }

  // 視口邊界保護:選單超出右邊或下邊時往內推
  const MENU_W = 220
  const MENU_H = 240
  const safeX = Math.min(x, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(y, window.innerHeight - MENU_H - 8)

  return (
    <div
      ref={ref}
      className="cardbox-context-menu"
      style={{ left: safeX, top: safeY }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        type="button"
        onClick={onAskAi}
        disabled={!aiOk}
        title={aiOk ? '送出問題,把回答存成新卡並連回此卡' : AI_UNAVAILABLE_HINT}
        data-ai-button="ask"
      >
        <span className="icon">✨</span>
        <span className="label">問 AI…</span>
      </button>
      <div className="cardbox-context-menu-divider" />
      <button type="button" onClick={onExportMd}>
        <span className="icon">📥</span>
        <span className="label">匯出為 .md</span>
      </button>
      <button type="button" onClick={onExportPng}>
        <span className="icon">🖼</span>
        <span className="label">匯出為 PNG</span>
      </button>
      <button type="button" onClick={onExportPdf}>
        <span className="icon">📄</span>
        <span className="label">匯出為 PDF</span>
      </button>
      <div className="cardbox-context-menu-divider" />
      <button type="button" className="danger" onClick={onDelete}>
        <span className="icon">🗑</span>
        <span className="label">刪除卡片</span>
        <span className="shortcut">Del</span>
      </button>
    </div>
  )
}
