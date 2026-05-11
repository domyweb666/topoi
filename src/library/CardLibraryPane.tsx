import { useMemo, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { extractTags } from '../card/tags'
import { LIBRARY_DRAG_MIME } from './dragToCanvas'

// 卡片庫 — Heptabase 風格 grid 視圖
//
// 行為決策(2026-05-10 多米敲定):
// - 點 tile = 開全螢幕編輯器(useUiStore.setFullscreenCardId)
// - tile 上顯示 tag chip,只看不能改;改 tag 要去 TagLibraryPane 或進編輯器改 md
// - 「+ Card」加在最上面:addCardOnly + setFullscreenCardId
// - 不在白板上的 tile 可拖到白板;在白板上的 tile 灰色不可拖

const PREVIEW_LEN = 200

function previewBody(md: string): { title: string; body: string } {
  const lines = md.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return { title: '', body: '' }
  const first = lines[0] ?? ''
  const title = first.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  const body = lines.slice(1).join(' ').slice(0, PREVIEW_LEN)
  return { title, body }
}

type Filter = 'all' | 'unplaced' | 'placed'

export function CardLibraryPane() {
  const cards = useCardStore((s) => s.cards)
  const placements = useCardStore((s) => s.placements)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')

  const list = useMemo(() => {
    const arr: { id: string; md: string; updatedAt: number; inBoard: boolean }[] = []
    cards.forEach((c) => {
      const inBoard = placements.has(c.id)
      if (filter === 'unplaced' && inBoard) return
      if (filter === 'placed' && !inBoard) return
      if (query && !c.md.toLowerCase().includes(query.toLowerCase())) return
      arr.push({ id: c.id, md: c.md, updatedAt: c.updatedAt, inBoard })
    })
    // 不在白板上的優先,接著按更新時間 desc
    arr.sort((a, b) => {
      if (a.inBoard !== b.inBoard) return a.inBoard ? 1 : -1
      return b.updatedAt - a.updatedAt
    })
    return arr
  }, [cards, placements, filter, query])

  const counts = useMemo(() => {
    let placed = 0
    let unplaced = 0
    cards.forEach((c) => {
      if (placements.has(c.id)) placed++
      else unplaced++
    })
    return { placed, unplaced, all: cards.size }
  }, [cards, placements])

  const handleAddCard = () => {
    const id = crypto.randomUUID()
    const now = Date.now()
    useCardStore.getState().addCardOnly({
      id,
      md: '# ',
      metadata: {},
      createdAt: now,
      updatedAt: now,
    })
    useUiStore.getState().setFullscreenCardId(id)
  }

  return (
    <div className="cardbox-library-pane">
      <div className="cardbox-library-actionbar">
        <button type="button" className="cardbox-library-add-btn" onClick={handleAddCard}>
          + Card
        </button>
        <button
          type="button"
          className="cardbox-library-import-btn"
          onClick={() => useUiStore.getState().setImportOpen(true)}
          title="匯入卡片(從檔案 / 文字)"
        >
          ⤓ 匯入
        </button>
        <input
          className="cardbox-library-search"
          type="text"
          placeholder="搜尋卡片內容…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="cardbox-library-tabs">
        <FilterBtn active={filter === 'all'} onClick={() => setFilter('all')}>
          全部 ({counts.all})
        </FilterBtn>
        <FilterBtn active={filter === 'unplaced'} onClick={() => setFilter('unplaced')}>
          庫裡 ({counts.unplaced})
        </FilterBtn>
        <FilterBtn active={filter === 'placed'} onClick={() => setFilter('placed')}>
          板上 ({counts.placed})
        </FilterBtn>
      </div>
      <div className="cardbox-library-hint">不在白板的卡片可拖到白板上</div>
      <div className="cardbox-library-grid">
        {list.length === 0 ? (
          <div className="cardbox-sidebar-empty">沒有卡片</div>
        ) : (
          list.map((it) => <LibraryTile key={it.id} id={it.id} md={it.md} inBoard={it.inBoard} />)
        )}
      </div>
    </div>
  )
}

function FilterBtn({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={'cardbox-library-tab' + (active ? ' is-active' : '')}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function LibraryTile({ id, md, inBoard }: { id: string; md: string; inBoard: boolean }) {
  const { title, body } = previewBody(md)
  const tags = extractTags(md)

  const onClick = () => {
    if (inBoard) {
      // 已在白板上:跳到該卡並進編輯(對齊 RightSidebar 點卡片的行為)
      const p = useCardStore.getState().placements.get(id)
      if (!p) return
      useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
      useEditingStore.getState().setEditing(id)
      return
    }
    // 庫裡卡:開全螢幕編輯器
    useUiStore.getState().setFullscreenCardId(id)
  }

  return (
    <div
      className={'cardbox-library-tile' + (inBoard ? ' is-in-board' : ' is-draggable')}
      draggable={!inBoard}
      onDragStart={(e) => {
        if (inBoard) {
          e.preventDefault()
          return
        }
        e.dataTransfer.setData(LIBRARY_DRAG_MIME, id)
        e.dataTransfer.setData('text/plain', id)
        e.dataTransfer.effectAllowed = 'copyMove'
      }}
      onClick={onClick}
      title={inBoard ? '已在白板上 — 不可拖曳,點擊跳到該卡' : '點擊全螢幕編輯,或拖到白板'}
    >
      <div className="cardbox-library-tile-title">
        {title || <em style={{ color: '#9b9bab' }}>(空白卡片)</em>}
      </div>
      {body && <div className="cardbox-library-tile-body">{body}</div>}
      {tags.length > 0 && (
        <div className="cardbox-library-tile-tags">
          {tags.slice(0, 4).map((t) => (
            <span key={t} className="cardbox-library-tile-tag">
              #{t}
            </span>
          ))}
          {tags.length > 4 && (
            <span className="cardbox-library-tile-tag is-more">+{tags.length - 4}</span>
          )}
        </div>
      )}
      {inBoard && (
        <span className="cardbox-library-tile-badge">
          <span className="cardbox-library-tile-lock" aria-hidden>🔒</span>
          板上
        </span>
      )}
    </div>
  )
}
