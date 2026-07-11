import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCardStore } from '../store/cardStore'
import { useTagStore } from '../tag/tagStore'
import { useCardTagPickerStore } from './cardTagPickerStore'
import { extractCardTags } from './tags'
import { isValidTag } from '../tag/tagOps'
import { appToast } from '../app/dialogStore'
import { acquireSnapMenuBusy } from '../canvas/snapshotScheduler'

// 卡片標籤選單(2026-07-06,參考 Heptabase 的 Manage tags)。
// 從 CardInfoPanel 的「管理標籤」按鈕打開(打開時關掉卡片資訊面板,避免畫面太亂)。
// 固定置中的大版面:上方輸入框、中間 tag 清單(↑↓ 選、Enter 套用、打勾 = 已有)、
// 下方 footer 顯示這張卡的標題 + Select 提示。

function cardTitle(md: string, maxLen = 40): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned
}

// 掛在 App 根層,自己讀 store 決定要不要顯示
export function CardTagPicker() {
  const cardId = useCardTagPickerStore((s) => s.cardId)
  const close = useCardTagPickerStore((s) => s.close)
  if (!cardId) return null
  return <CardTagPickerInner cardId={cardId} onClose={close} />
}

type Item = { kind: 'tag'; tag: string; on: boolean } | { kind: 'create'; name: string }

function CardTagPickerInner({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const cards = useCardStore((s) => s.cards)
  const registered = useTagStore((s) => s.registeredTags)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const card = cards.get(cardId)
  const cardTags = useMemo(() => (card ? extractCardTags(card) : []), [card])
  const cardTagSet = useMemo(() => new Set(cardTags), [cardTags])

  const allTags = useMemo(() => {
    const set = new Set<string>(registered)
    cards.forEach((c) => extractCardTags(c).forEach((t) => set.add(t)))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [cards, registered])

  const q = query.trim().toLowerCase()
  const cleanNew = query.trim().replace(/^#/, '')

  // 清單 = 符合的 tag(+ 若打的字是新的合法名稱,補一列「建立 #xxx」)
  const items = useMemo<Item[]>(() => {
    const filtered = q ? allTags.filter((t) => t.toLowerCase().includes(q)) : allTags
    const list: Item[] = filtered.map((t) => ({ kind: 'tag', tag: t, on: cardTagSet.has(t) }))
    if (cleanNew.length > 0 && !allTags.some((t) => t.toLowerCase() === cleanNew.toLowerCase())) {
      list.push({ kind: 'create', name: cleanNew })
    }
    return list
  }, [q, cleanNew, allTags, cardTagSet])

  // query 改變 → active 歸零(避免指到不存在的列)。render 期間調整,不走 effect
  const [prevQuery, setPrevQuery] = useState(query)
  if (prevQuery !== query) {
    setPrevQuery(query)
    setActive(0)
  }

  // 標籤選單開著期間暫停快照佇列:多次切 tag 都在改 md,不讓它每次立刻重拍縮圖卡住
  useEffect(() => acquireSnapMenuBusy(), [])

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

  const toggle = (tag: string) => {
    if (!card) return
    // tag 存 metadata.tags,不寫進內文
    if (cardTagSet.has(tag)) {
      useCardStore.getState().setMetadata(cardId, { tags: cardTags.filter((t) => t !== tag) })
    } else {
      useTagStore.getState().registerTag(tag)
      useCardStore.getState().setMetadata(cardId, { tags: [...cardTags, tag] })
    }
  }

  const create = (name: string) => {
    if (!isValidTag(name)) {
      appToast('Tag 名稱不合法(只能用中英數 / _ / -)', 'error')
      return
    }
    toggle(name)
    setQuery('')
  }

  const applyItem = (it: Item | undefined) => {
    if (!it) return
    if (it.kind === 'tag') toggle(it.tag)
    else create(it.name)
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
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              applyItem(items[active])
            }
          }}
          placeholder="Add tag…"
        />

        <div className="cardbox-tag-picker-list">
          {items.length === 0 ? (
            <div className="cardbox-tag-picker-empty">沒有符合的標籤</div>
          ) : (
            items.map((it, i) => {
              const label = it.kind === 'tag' ? it.tag : it.name
              const on = it.kind === 'tag' && it.on
              return (
                <button
                  key={(it.kind === 'create' ? 'new:' : 'tag:') + label}
                  type="button"
                  className={
                    'cardbox-tag-picker-item' +
                    (i === active ? ' is-active' : '') +
                    (it.kind === 'create' ? ' is-create' : '')
                  }
                  onMouseEnter={() => setActive(i)}
                  onClick={() => applyItem(it)}
                >
                  <span className="cardbox-tag-picker-hash">#</span>
                  <span className="cardbox-tag-picker-name">
                    {it.kind === 'create' ? `建立 “${label}”` : label}
                  </span>
                  {on && <span className="cardbox-tag-picker-on">✓</span>}
                </button>
              )
            })
          )}
        </div>

        <div className="cardbox-tag-picker-footer">
          <span className="cardbox-tag-picker-cardtitle">
            <span className="cardbox-tag-picker-doc">📄</span>
            {cardTitle(card.md) || '(空白卡片)'}
          </span>
          <span className="cardbox-tag-picker-hint">
            Select <kbd>⏎</kbd>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
