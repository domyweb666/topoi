import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCardStore } from '../store/cardStore'
import { useTagStore } from '../tag/tagStore'
import { useCardTagPickerStore } from './cardTagPickerStore'
import { extractTags, extractCardTags } from './tags'
import { isValidTag, removeTagFromMd } from '../tag/tagOps'
import { appToast } from '../app/dialogStore'

// 卡片標籤選單(2026-07-06,參考 Heptabase 的 Manage tags)。
// 從 CardInfoPanel 的「管理標籤」按鈕打開(打開時關掉卡片資訊面板,避免畫面太亂):
//   - 上方輸入框:打字篩選現有 tag,或直接建新 tag
//   - 清單:所有已知 tag(註冊 ∪ 全卡出現過的),打勾 = 這張卡已有,點一下切換
//   - 沒有符合的字且合法 → 出現「建立 #xxx」

// 掛在 App 根層,自己讀 store 決定要不要顯示
export function CardTagPicker() {
  const cardId = useCardTagPickerStore((s) => s.cardId)
  const close = useCardTagPickerStore((s) => s.close)
  if (!cardId) return null
  return <CardTagPickerInner cardId={cardId} onClose={close} />
}

function CardTagPickerInner({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const cards = useCardStore((s) => s.cards)
  const registered = useTagStore((s) => s.registeredTags)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const card = cards.get(cardId)
  const cardTags = useMemo(() => (card ? extractTags(card.md) : []), [card])
  const cardTagSet = useMemo(() => new Set(cardTags), [cardTags])

  const allTags = useMemo(() => {
    const set = new Set<string>(registered)
    cards.forEach((c) => extractCardTags(c).forEach((t) => set.add(t)))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [cards, registered])

  const q = query.trim().toLowerCase()
  const filtered = q ? allTags.filter((t) => t.toLowerCase().includes(q)) : allTags
  const cleanNew = query.trim().replace(/^#/, '')
  const canCreate =
    cleanNew.length > 0 && !allTags.some((t) => t.toLowerCase() === cleanNew.toLowerCase())

  const toggle = (tag: string) => {
    if (!card) return
    if (cardTagSet.has(tag)) {
      useCardStore.getState().updateMd(cardId, removeTagFromMd(card.md, tag))
    } else {
      useTagStore.getState().registerTag(tag)
      const sep = card.md.endsWith('\n') || card.md === '' ? '' : ' '
      useCardStore.getState().updateMd(cardId, card.md + sep + `#${tag}`)
    }
  }

  const create = () => {
    if (!isValidTag(cleanNew)) {
      appToast('Tag 名稱不合法(只能用中英數 / _ / -,且不可全數字)', 'error')
      return
    }
    toggle(cleanNew)
    setQuery('')
  }

  if (!card) return null

  return createPortal(
    <div className="cardbox-tag-picker-backdrop" onMouseDown={onClose}>
      <div className="cardbox-tag-picker" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="cardbox-tag-picker-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (filtered.length > 0) toggle(filtered[0])
              else if (canCreate) create()
            }
          }}
          placeholder="搜尋或新增標籤…"
        />

        <div className="cardbox-tag-picker-list">
          {filtered.map((t) => {
            const on = cardTagSet.has(t)
            return (
              <button
                key={t}
                type="button"
                className={'cardbox-tag-picker-item' + (on ? ' is-on' : '')}
                onClick={() => toggle(t)}
              >
                <span className="cardbox-tag-picker-check">{on ? '✓' : ''}</span>
                <span className="cardbox-tag-picker-name">#{t}</span>
              </button>
            )
          })}

          {canCreate && (
            <button
              type="button"
              className="cardbox-tag-picker-item is-create"
              onClick={create}
            >
              <span className="cardbox-tag-picker-check">＋</span>
              <span className="cardbox-tag-picker-name">建立 #{cleanNew}</span>
            </button>
          )}

          {filtered.length === 0 && !canCreate && (
            <div className="cardbox-tag-picker-empty">沒有符合的標籤</div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
