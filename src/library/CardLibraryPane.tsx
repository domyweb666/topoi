import { useCallback, useEffect, useMemo, useState } from 'react'
import { LibraryTileMenu, type TileMenu } from './LibraryTileMenu'
import { newCardMd } from '../card/cardTemplate'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { extractCardTags } from '../card/tags'
import { LIBRARY_DRAG_MIME } from './dragToCanvas'

// 卡片庫 — Heptabase 風格 grid 視圖
//
// 行為決策(2026-05-10 多米敲定):
// - 點 tile = 開全螢幕編輯器(useUiStore.setFullscreenCardId)
// - tile 上顯示 tag chip,只看不能改;改 tag 要去 TagLibraryPane 或進編輯器改 md
// - 「+ Card」加在最上面:addCardOnly + setFullscreenCardId
// - 不在白板上的 tile 可拖到白板;在白板上的 tile 灰色不可拖

const PREVIEW_LEN = 200

// 一次最多掛這麼多 tile,點「顯示更多」再加一批。
// 為什麼要 cap:10000 卡全掛 DOM 開面板會凍結數秒,之後每次 re-render 都要
// reconcile 全清單。200 張已超過一個面板高度能看到的量
const TILE_BATCH = 200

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
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [visibleLimit, setVisibleLimit] = useState(TILE_BATCH)
  const [menu, setMenu] = useState<TileMenu | null>(null)
  // 穩定的 onClose:選單的 effect 依賴它,每次 render 換新函式會讓監聽一直重掛
  const closeMenu = useCallback(() => setMenu(null), [])

  // 節流訂閱(照 Minimap 的既有模式):不直接訂閱 cards/placements Map ref。
  // 面板開著拖卡時 placements 每幀換新 ref,直接訂閱 = 每幀全量重算清單 +
  // reconcile 全部 tile,10k 卡直接掉幀。改成 store 變動只排程 300ms 後一次 tick,
  // 清單是「所有卡片」不是即時視圖,300ms 的更新延遲看不出來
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

  // 換篩選 / 搜尋時回到第一批。render 期間調整,不走 effect
  const [prevListKey, setPrevListKey] = useState(`${filter} ${query}`)
  const listKey = `${filter} ${query}`
  if (prevListKey !== listKey) {
    setPrevListKey(listKey)
    setVisibleLimit(TILE_BATCH)
  }

  // 一趟掃描同時算清單與計數(tick 驅動,store 用 getState 即時讀)
  const { list, counts } = useMemo(() => {
    const { cards, placements } = useCardStore.getState()
    const arr: { id: string; md: string; updatedAt: number; inBoard: boolean }[] = []
    let placed = 0
    const q = query.toLowerCase()
    cards.forEach((c) => {
      const inBoard = placements.has(c.id)
      if (inBoard) placed++
      if (filter === 'unplaced' && inBoard) return
      if (filter === 'placed' && !inBoard) return
      if (q && !c.md.toLowerCase().includes(q)) return
      arr.push({ id: c.id, md: c.md, updatedAt: c.updatedAt, inBoard })
    })
    // 不在白板上的優先,接著按更新時間 desc
    arr.sort((a, b) => {
      if (a.inBoard !== b.inBoard) return a.inBoard ? 1 : -1
      return b.updatedAt - a.updatedAt
    })
    return {
      list: arr,
      counts: { placed, unplaced: cards.size - placed, all: cards.size },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, filter, query])

  const shown = visibleLimit < list.length ? list.slice(0, visibleLimit) : list

  const handleAddCard = () => {
    const id = crypto.randomUUID()
    const now = Date.now()
    useCardStore.getState().addCardOnly({
      id,
      md: newCardMd(),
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
          shown.map((it) => (
            <LibraryTile
              key={it.id}
              id={it.id}
              md={it.md}
              inBoard={it.inBoard}
              onContextMenu={(x, y) => setMenu({ id: it.id, x, y })}
            />
          ))
        )}
        {list.length > shown.length && (
          <button
            type="button"
            className="cardbox-library-more-btn"
            onClick={() => setVisibleLimit((v) => v + TILE_BATCH)}
          >
            顯示更多(還有 {list.length - shown.length} 張)
          </button>
        )}
      </div>
      {menu && <LibraryTileMenu menu={menu} onClose={closeMenu} />}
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

function LibraryTile({
  id,
  md,
  inBoard,
  onContextMenu,
}: {
  id: string
  md: string
  inBoard: boolean
  onContextMenu: (x: number, y: number) => void
}) {
  const { title, body } = previewBody(md)
  const card = useCardStore.getState().cards.get(id)
  const tags = card ? extractCardTags(card) : []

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
      onContextMenu={(e) => {
        e.preventDefault()
        onContextMenu(e.clientX, e.clientY)
      }}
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
