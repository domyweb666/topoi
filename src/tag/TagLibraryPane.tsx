import { useEffect, useMemo, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { applyMetadataBatch, type MetadataBatchEntry } from '../history/historyStore'
import { useUiStore } from '../store/uiStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { extractCardTags } from '../card/tags'
import { isValidTag } from './tagOps'
import { useTagStore } from './tagStore'
import { appConfirm, appToast } from '../app/dialogStore'
import { IconSearch } from '../card/icons'
import { ILLUSTRATIONS } from '../assets/illustrations'

// Tag 庫面板:列出所有 tag → 數量,可改名 / 刪除 / 套篩選 / 新增 / 搜尋
//
// 資料來源是「註冊過的 tag ∪ 卡片 md 裡實際出現的 tag」,
// count 都來自 md 抽取(註冊但沒卡片用 → count = 0)
//
// 為什麼不重用 RightSidebar 的 TagsPane:
// 那邊的 onClick 行為是「跳到第一張卡」,這邊是「套白板篩選」,
// 行為差異夠大,合併成一個元件反而要塞 mode prop,不如各自寫

function previewLine(md: string, maxLen = 40): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned
}

export function TagLibraryPane() {
  const tagFilter = useUiStore((s) => s.tagFilter)
  const setTagFilter = useUiStore((s) => s.setTagFilter)
  const registered = useTagStore((s) => s.registeredTags)
  const registerTag = useTagStore((s) => s.registerTag)
  const unregisterTag = useTagStore((s) => s.unregisterTag)
  const renameTag = useTagStore((s) => s.renameTag)

  const [expanded, setExpanded] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [draftNew, setDraftNew] = useState('')

  // 節流訂閱:不直接訂閱 cards Map ref(編輯 flush / 拖卡都會換 ref,
  // 面板開著時每次都全量重聚合)。store 變動只排程 300ms 後一次 tick
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let timer: number | null = null
    const schedule = () => {
      if (timer !== null) return
      timer = window.setTimeout(() => {
        timer = null
        setTick((t) => t + 1)
      }, 300)
    }
    const unsub = useCardStore.subscribe(schedule)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      unsub()
    }
  }, [])

  // 註冊 ∪ md 抽取,count 用 md 實際出現次數。
  // 用 extractCardTags(cardCache 上限 12000,以 cardId@updatedAt 為 key)而不是
  // extractTags(mdCache 上限 2000):10k 卡時 mdCache 會 LRU 互洗等於沒快取,
  // 每次聚合都重跑全部 regex;cardCache 是照目標規模設計的,內容沒變就穩定命中
  const aggregated = useMemo(() => {
    const cards = useCardStore.getState().cards
    const map = new Map<string, string[]>()
    registered.forEach((t) => map.set(t, []))
    cards.forEach((c) => {
      for (const t of extractCardTags(c)) {
        const arr = map.get(t)
        if (arr) arr.push(c.id)
        else map.set(t, [c.id])
      }
    })
    return Array.from(map.entries()).sort((a, b) => {
      if (b[1].length !== a[1].length) return b[1].length - a[1].length
      return a[0].localeCompare(b[0])
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, registered])

  const filtered = useMemo(() => {
    if (!query.trim()) return aggregated
    const q = query.trim().toLowerCase()
    return aggregated.filter(([t]) => t.toLowerCase().includes(q))
  }, [aggregated, query])

  const handleRename = (oldTag: string) => {
    const newTag = draftName.trim()
    setEditing(null)
    setDraftName('')
    if (!newTag || newTag === oldTag) return
    if (!isValidTag(newTag)) {
      appToast('Tag 名稱不合法(只能用中英數 / _ / -)', 'error')
      return
    }
    // tag 存 metadata.tags:把 oldTag 換 newTag(去重)。
    // 一次批次 set + 一筆複合 history(M3+M6):改到 N 張卡也可 Ctrl+Z 整批還原
    const store = useCardStore.getState()
    const entries: MetadataBatchEntry[] = []
    store.cards.forEach((c) => {
      const tags = extractCardTags(c)
      if (!tags.includes(oldTag)) return
      entries.push({
        id: c.id,
        before: { tags },
        after: { tags: Array.from(new Set(tags.map((t) => (t === oldTag ? newTag : t)))) },
      })
    })
    applyMetadataBatch(entries)
    if (registered.has(oldTag)) renameTag(oldTag, newTag)
    if (tagFilter === oldTag) setTagFilter(newTag)
  }

  const handleRemove = async (tag: string) => {
    const count = aggregated.find((e) => e[0] === tag)?.[1].length ?? 0
    const msg = count === 0
      ? `要刪除 #${tag} 嗎?`
      : `要刪除 #${tag} 嗎?(會從 ${count} 張卡片裡移除)`
    if (!(await appConfirm(msg, { title: '刪除 Tag', danger: true }))) return
    if (count > 0) {
      const store = useCardStore.getState()
      const entries: MetadataBatchEntry[] = []
      store.cards.forEach((c) => {
        const tags = extractCardTags(c)
        if (!tags.includes(tag)) return
        entries.push({ id: c.id, before: { tags }, after: { tags: tags.filter((t) => t !== tag) } })
      })
      applyMetadataBatch(entries)
    }
    if (registered.has(tag)) unregisterTag(tag)
    if (tagFilter === tag) setTagFilter(null)
    if (expanded === tag) setExpanded(null)
  }

  const handleCommitNew = () => {
    const name = draftNew.trim().replace(/^#/, '')
    setAdding(false)
    setDraftNew('')
    if (!name) return
    if (!isValidTag(name)) {
      appToast('Tag 名稱不合法(只能用中英數 / _ / -)', 'error')
      return
    }
    registerTag(name)
  }

  return (
    <div className="cardbox-tag-library">
      <div className="cardbox-tag-toolbar">
        {/* 搜尋:找現有標籤(放大鏡 icon 一眼看出是搜尋) */}
        <div className="cardbox-tag-search-wrap">
          <IconSearch className="cardbox-tag-search-icon" />
          <input
            className="cardbox-tag-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋現有標籤…"
          />
        </div>
        {/* 新增:建一個全新標籤(明確文字按鈕,跟搜尋分開) */}
        {adding ? (
          <input
            autoFocus
            className="cardbox-tag-new-input"
            value={draftNew}
            onChange={(e) => setDraftNew(e.target.value)}
            onKeyDown={(e) => {
              // IME 守衛(M26):注音/拼音按 Enter 選字不是提交
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') handleCommitNew()
              if (e.key === 'Escape') {
                setAdding(false)
                setDraftNew('')
              }
            }}
            onBlur={handleCommitNew}
            placeholder="輸入新標籤名稱,Enter 建立"
          />
        ) : (
          <button
            type="button"
            className="cardbox-tag-add-btn"
            onClick={() => setAdding(true)}
          >
            ＋ 新增標籤
          </button>
        )}
      </div>

      {tagFilter && (
        <div className="cardbox-tag-filter-bar">
          <span>白板篩選:#{tagFilter}</span>
          <button type="button" onClick={() => setTagFilter(null)}>
            清除
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        aggregated.length === 0 ? (
          <div className="cardbox-sidebar-empty cardbox-empty-illus">
            <img src={ILLUSTRATIONS.emptyTags} alt="" width={120} height={120} />
            <span>還沒有任何標籤。按「新增標籤」,或在卡片裡打 #標籤。</span>
          </div>
        ) : (
          <div className="cardbox-sidebar-empty">沒有符合的標籤</div>
        )
      ) : (
        filtered.map(([tag, ids]) => (
          <TagRow
            key={tag}
            tag={tag}
            cardIds={ids}
            expanded={expanded === tag}
            editing={editing === tag}
            draftName={draftName}
            isFiltered={tagFilter === tag}
            onToggleExpand={() => setExpanded(expanded === tag ? null : tag)}
            onStartEdit={() => {
              setEditing(tag)
              setDraftName(tag)
            }}
            onChangeDraft={setDraftName}
            onCommitEdit={() => handleRename(tag)}
            onCancelEdit={() => {
              setEditing(null)
              setDraftName('')
            }}
            onRemove={() => void handleRemove(tag)}
            onToggleFilter={() => setTagFilter(tagFilter === tag ? null : tag)}
          />
        ))
      )}
    </div>
  )
}

type TagRowProps = {
  tag: string
  cardIds: string[]
  expanded: boolean
  editing: boolean
  draftName: string
  isFiltered: boolean
  onToggleExpand: () => void
  onStartEdit: () => void
  onChangeDraft: (v: string) => void
  onCommitEdit: () => void
  onCancelEdit: () => void
  onRemove: () => void
  onToggleFilter: () => void
}

function TagRow(p: TagRowProps) {
  // 不訂閱 cards Map(每列都訂閱 = 任何卡變動全部列 re-render);
  // 父層 300ms tick 重渲染時會帶著本列拿到新 preview,即時性夠用
  const cards = useCardStore.getState().cards

  return (
    <div className={'cardbox-tag-row' + (p.isFiltered ? ' is-filtered' : '')}>
      <div className="cardbox-tag-row-header">
        {p.editing ? (
          <input
            autoFocus
            className="cardbox-tag-rename-input"
            value={p.draftName}
            onChange={(e) => p.onChangeDraft(e.target.value)}
            onKeyDown={(e) => {
              // IME 守衛(M26):注音/拼音按 Enter 選字不是提交
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') p.onCommitEdit()
              if (e.key === 'Escape') p.onCancelEdit()
            }}
            onBlur={p.onCommitEdit}
          />
        ) : (
          <button
            type="button"
            className="cardbox-tag-row-name"
            onClick={p.onToggleExpand}
            onDoubleClick={p.onStartEdit}
            title="單擊展開,雙擊改名"
          >
            <span>#{p.tag}</span>
            <span className="cardbox-tag-row-count">{p.cardIds.length}</span>
          </button>
        )}
        <div className="cardbox-tag-row-actions">
          <button
            type="button"
            className={'cardbox-tag-row-action' + (p.isFiltered ? ' is-on' : '')}
            onClick={p.onToggleFilter}
            title="用此 tag 篩選白板"
          >
            ⌕
          </button>
          <button
            type="button"
            className="cardbox-tag-row-action"
            onClick={p.onStartEdit}
            title="改名"
          >
            ✎
          </button>
          <button
            type="button"
            className="cardbox-tag-row-action is-danger"
            onClick={p.onRemove}
            title="刪除這個 tag"
          >
            ×
          </button>
        </div>
      </div>
      {p.expanded && p.cardIds.length > 0 && (
        <div className="cardbox-tag-row-cards">
          {p.cardIds.map((id) => {
            const c = cards.get(id)
            if (!c) return null
            return (
              <button
                key={id}
                type="button"
                className="cardbox-tag-card-item"
                onClick={() => jumpToCard(id)}
                title={c.md}
              >
                {previewLine(c.md) || <em style={{ color: '#9b9bab' }}>(空白卡片)</em>}
              </button>
            )
          })}
        </div>
      )}
      {p.expanded && p.cardIds.length === 0 && (
        <div className="cardbox-tag-row-empty">這個 tag 還沒被任何卡片用到</div>
      )}
    </div>
  )
}

function jumpToCard(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  useEditingStore.getState().setEditing(cardId)
}
