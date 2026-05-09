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
import { extractTags } from './tags'

// 卡片配色 — 跟 SECTION_COLORS 同套,但「無色」放第一個讓使用者退回預設
const CARD_COLORS = [
  null, // 無色
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#0f0f17', // black
] as const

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
  const currentColor = (card.metadata['color'] as string | undefined) ?? null
  const onColorClick = (c: string | null) => {
    useCardStore.getState().setMetadata(cardId, { color: c })
  }
  const tags = extractTags(card.md)
  const onRemoveTag = (tag: string) => {
    // 把所有 `#tag` 出現的位置移除(連同前面的空白與後面的單一空白)
    const re = new RegExp(`\\s?#${tag.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}(?![\\p{Script=Han}A-Za-z0-9_-])`, 'gu')
    const nextMd = card.md.replace(re, '')
    useCardStore.getState().updateMd(cardId, nextMd)
  }
  // 卡片資訊
  const wordCount = card.md.replace(/\s+/g, '').length // 中文/混合內容,字元數比「英文 word」更直覺
  const charCount = card.md.length
  const fmt = (ts: number) => new Date(ts).toISOString().slice(0, 10)

  // Default size:回到 280×200(對齊既有 makeNewCard 預設)
  const onDefaultSize = () => {
    close()
    const p = useCardStore.getState().placements.get(cardId)
    if (!p) return
    pushHistory({
      kind: 'resizeCard',
      id: cardId,
      before: { x: p.x, y: p.y, width: p.width, height: p.height },
      after: { x: p.x, y: p.y, width: 280, height: 200 },
    })
    useCardStore.getState().setPlacementBox(cardId, p.x, p.y, 280, 200)
  }

  // Fit to content:量測實際內容高度後縮到合適大小
  // 用 querySelector 取此卡的 .cardbox-card-body scrollHeight,寬度保留
  const onFitToContent = () => {
    close()
    const p = useCardStore.getState().placements.get(cardId)
    if (!p) return
    // 等下一個 frame,讓 close() 後的 DOM 穩下來
    requestAnimationFrame(() => {
      const cardEl = document.querySelector<HTMLElement>(`[data-card="${cardId}"]`)
      if (!cardEl) return
      const body = cardEl.querySelector<HTMLElement>('.cardbox-card-body')
      // 編輯中沒有 .cardbox-card-body,改抓 contenteditable
      const measureEl = body ?? cardEl.querySelector<HTMLElement>('[contenteditable="true"]')
      if (!measureEl) return
      // 預留 padding(卡片本身 16+16 = 32)+ tag chip 區
      const contentHeight = measureEl.scrollHeight
      const newH = Math.max(80, Math.min(1200, contentHeight + 40))
      pushHistory({
        kind: 'resizeCard',
        id: cardId,
        before: { x: p.x, y: p.y, width: p.width, height: p.height },
        after: { x: p.x, y: p.y, width: p.width, height: newH },
      })
      useCardStore.getState().setPlacementBox(cardId, p.x, p.y, p.width, newH)
    })
  }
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
  const MENU_W = 240
  const MENU_H = 420
  const safeX = Math.min(x, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(y, window.innerHeight - MENU_H - 8)

  return (
    <div
      ref={ref}
      className="cardbox-context-menu"
      style={{ left: safeX, top: safeY }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 卡片色彩 */}
      <div className="cardbox-context-menu-section-label">卡片色彩</div>
      <div className="cardbox-context-menu-colors">
        {CARD_COLORS.map((c, i) => (
          <button
            key={i}
            type="button"
            className={`cardbox-color-swatch${currentColor === c ? ' is-active' : ''}`}
            style={{ background: c ?? 'transparent', border: c ? '1px solid rgba(0,0,0,0.05)' : '1px dashed #c8c8d0' }}
            onClick={() => onColorClick(c)}
            title={c ?? '無色'}
          >
            {c === null && <span style={{ fontSize: 11, color: '#9b9bab' }}>×</span>}
          </button>
        ))}
      </div>
      <div className="cardbox-context-menu-divider" />
      {/* 管理 Tag */}
      <div className="cardbox-context-menu-section-label">標籤</div>
      <div className="cardbox-context-menu-tags">
        {tags.length === 0 ? (
          <span className="cardbox-context-menu-tags-empty">(無 tag,在內文打 #xxx 自動加)</span>
        ) : (
          tags.map((t) => (
            <span key={t} className="cardbox-context-menu-tag-pill">
              <span>#{t}</span>
              <button
                type="button"
                className="cardbox-context-menu-tag-remove"
                onClick={() => onRemoveTag(t)}
                title="移除這個 tag"
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>
      <div className="cardbox-context-menu-divider" />
      {/* 卡片資訊 */}
      <div className="cardbox-context-menu-info">
        <div><span className="k">建立</span><span className="v">{fmt(card.createdAt)}</span></div>
        <div><span className="k">更新</span><span className="v">{fmt(card.updatedAt)}</span></div>
        <div><span className="k">字元</span><span className="v">{charCount}</span></div>
        <div><span className="k">字數</span><span className="v">{wordCount}</span></div>
      </div>
      <div className="cardbox-context-menu-divider" />
      <button type="button" onClick={onDefaultSize}>
        <span className="icon">▭</span>
        <span className="label">Default size</span>
      </button>
      <button type="button" onClick={onFitToContent}>
        <span className="icon">⇲</span>
        <span className="label">Fit to content</span>
      </button>
      <div className="cardbox-context-menu-divider" />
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
