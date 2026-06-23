import { useEffect, useMemo, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useCardInfoStore } from './cardInfoStore'
import { useTagStore } from '../tag/tagStore'
import { extractTags } from './tags'
import { isValidTag } from '../tag/tagOps'
import { appToast } from '../app/dialogStore'

// 卡片資訊面板(2026-05-10)
// 從右鍵選單的「卡片資訊」項打開,取代原來分散的「標籤 / 建立更新字數 / 反向連結」三段
//
// 為什麼自己一個 popover 不再用 sub-menu:
// 內容含可點清單(backlinks)、可輸入框(add tag),需要持續存在;hover sub-menu 一離開就關不適合

const PANEL_W = 320

function firstLine(md: string, maxLen = 40): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned
}

function fmtDate(ts: number): string {
  const d = new Date(ts)
  // e.g. May 10, 2026
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function CardInfoPanel() {
  const cardId = useCardInfoStore((s) => s.cardId)
  const close = useCardInfoStore((s) => s.close)
  // 訂閱整個 cards Map,當這張卡 md/metadata 改了會 re-render
  const cards = useCardStore((s) => s.cards)
  const links = useLinkStore((s) => s.links)
  const [backlinksOpen, setBacklinksOpen] = useState(true)
  const [draftTag, setDraftTag] = useState('')

  useEffect(() => {
    if (!cardId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cardId, close])

  const card = cardId ? cards.get(cardId) : null

  const backlinks = useMemo(() => {
    if (!cardId) return []
    const arr: { fromId: string; title: string }[] = []
    links.forEach((l) => {
      if (l.toId !== cardId) return
      const src = cards.get(l.fromId)
      if (!src) return
      arr.push({ fromId: l.fromId, title: firstLine(src.md) || '(空白卡片)' })
    })
    // 去重(同一張卡可能透過 wikilink + manual 兩種方式連)
    const seen = new Set<string>()
    return arr.filter((b) => {
      if (seen.has(b.fromId)) return false
      seen.add(b.fromId)
      return true
    })
  }, [cardId, links, cards])

  const tags = useMemo(() => (card ? extractTags(card.md) : []), [card])

  if (!cardId || !card) return null

  const wordCount = card.md.split(/\s+/).filter(Boolean).length
  const charCount = card.md.replace(/\s+/g, '').length

  const onJumpTo = (id: string) => {
    const p = useCardStore.getState().placements.get(id)
    if (!p) return
    useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
    useEditingStore.getState().setEditing(id)
    close()
  }

  const onRemoveTag = (tag: string) => {
    const re = new RegExp(
      `\\s?#${tag.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?![\\p{Script=Han}A-Za-z0-9_-])`,
      'gu',
    )
    useCardStore.getState().updateMd(cardId, card.md.replace(re, ''))
  }

  const onAddTag = () => {
    const name = draftTag.trim().replace(/^#/, '')
    setDraftTag('')
    if (!name) return
    if (!isValidTag(name)) {
      appToast('Tag 名稱不合法(只能用中英數 / _ / -,且不可全數字)', 'error')
      return
    }
    if (tags.includes(name)) return // 已有
    // 註冊到 tag store(讓它出現在 tag 庫)+ 在 md 末尾追加 #name
    useTagStore.getState().registerTag(name)
    const sep = card.md.endsWith('\n') || card.md === '' ? '' : ' '
    useCardStore.getState().updateMd(cardId, card.md + sep + `#${name}`)
  }

  return (
    <div className="cardbox-card-info-backdrop" onMouseDown={close}>
      <div
        className="cardbox-card-info-panel is-modal"
        style={{ width: PANEL_W }}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
      <div className="cardbox-card-info-header">
        <span className="cardbox-card-info-icon">📄</span>
        <span className="cardbox-card-info-title">{firstLine(card.md) || '(空白卡片)'}</span>
      </div>

      <div className="cardbox-card-info-row">
        <span className="cardbox-card-info-key">🕒 Created</span>
        <span className="cardbox-card-info-val">{fmtDate(card.createdAt)}</span>
      </div>
      <div className="cardbox-card-info-row">
        <span className="cardbox-card-info-key">🕒 Updated</span>
        <span className="cardbox-card-info-val">{fmtDate(card.updatedAt)}</span>
      </div>
      <div className="cardbox-card-info-row">
        <span className="cardbox-card-info-key">T+ Count</span>
        <span className="cardbox-card-info-val">
          <strong>{wordCount}</strong> Words&nbsp;&nbsp;
          <strong>{charCount}</strong> Characters
        </span>
      </div>

      <div className="cardbox-card-info-section">
        <button
          type="button"
          className="cardbox-card-info-section-head"
          onClick={() => setBacklinksOpen((v) => !v)}
        >
          <span className={'cardbox-card-info-caret' + (backlinksOpen ? ' is-open' : '')}>▸</span>
          <span>↙ Backlinks ({backlinks.length})</span>
        </button>
        {backlinksOpen && (
          <div className="cardbox-card-info-backlinks">
            {backlinks.length === 0 ? (
              <div className="cardbox-card-info-empty">沒有反向連結</div>
            ) : (
              backlinks.map((b) => (
                <button
                  key={b.fromId}
                  type="button"
                  className="cardbox-card-info-backlink"
                  onClick={() => onJumpTo(b.fromId)}
                  title={`跳到「${b.title}」`}
                >
                  ◆ {b.title}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="cardbox-card-info-section">
        <div className="cardbox-card-info-section-head static">
          <span># Tags ({tags.length})</span>
        </div>
        <div className="cardbox-card-info-tags">
          {tags.map((t) => (
            <span key={t} className="cardbox-card-info-tag-pill">
              <span>#{t}</span>
              <button
                type="button"
                className="cardbox-card-info-tag-remove"
                onClick={() => onRemoveTag(t)}
                title="移除此 tag"
              >
                ×
              </button>
            </span>
          ))}
          <input
            className="cardbox-card-info-tag-input"
            type="text"
            value={draftTag}
            onChange={(e) => setDraftTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onAddTag()
              }
            }}
            onBlur={onAddTag}
            placeholder={tags.length === 0 ? 'Add tag…' : '+ tag'}
          />
        </div>
      </div>
      </div>
    </div>
  )
}
