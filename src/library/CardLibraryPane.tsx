import { useCallback, useEffect, useMemo, useState } from 'react'
import { LibraryTileMenu, type TileMenu } from './LibraryTileMenu'
import { LibraryTile, type TileClickMods } from './LibraryTile'
import { LibrarySelectionBar } from './LibrarySelectionBar'
import { useLibrarySelection, rangeIds } from './librarySelection'
import { newCardMd } from '../card/cardTemplate'
import { newQuestionSetMd, isQuestionSet } from '../card/questionSet'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'

// 卡片庫 — Heptabase 風格 grid 視圖
//
// 行為決策(2026-05-10 多米敲定):
// - 點 tile = 開全螢幕編輯器(useUiStore.setFullscreenCardId)
// - tile 上顯示 tag chip,只看不能改;改 tag 要去 TagLibraryPane 或進編輯器改 md
// - 「+ Card」加在最上面:addCardOnly + setFullscreenCardId
// - 不在白板上的 tile 可拖到白板;在白板上的 tile 灰色不可拖
//
// 2026-10-31 多米要求加批量選取:checkbox / Ctrl 點加減 / Shift 點一段,
// 選完可以一次刪掉,或一次拖一批到白板(見 librarySelection.ts 與 LibraryTile.tsx)

// 一次最多掛這麼多 tile,點「顯示更多」再加一批。
// 為什麼要 cap:10000 卡全掛 DOM 開面板會凍結數秒,之後每次 re-render 都要
// reconcile 全清單。200 張已超過一個面板高度能看到的量
const TILE_BATCH = 200

type Filter = 'all' | 'unplaced' | 'placed' | 'questions'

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

  // 關掉面板時清選取:選取只在看得到格子時才有意義,留著會讓下次開面板
  // 莫名其妙已經選了一堆
  useEffect(() => () => useLibrarySelection.getState().clear(), [])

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
    let questions = 0
    const q = query.toLowerCase()
    cards.forEach((c) => {
      const inBoard = placements.has(c.id)
      if (inBoard) placed++
      if (isQuestionSet(c.md)) questions++
      if (filter === 'unplaced' && inBoard) return
      if (filter === 'placed' && !inBoard) return
      if (filter === 'questions' && !isQuestionSet(c.md)) return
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
      counts: { placed, unplaced: cards.size - placed, all: cards.size, questions },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, filter, query])

  const shown = visibleLimit < list.length ? list.slice(0, visibleLimit) : list
  const shownIds = useMemo(() => shown.map((it) => it.id), [shown])

  // Shift / Ctrl 點 tile 的選取規則。範圍要以「目前看得到的順序」算,所以留在這裡
  const onSelectClick = useCallback(
    (id: string, mods: TileClickMods) => {
      const sel = useLibrarySelection.getState()
      if (mods.shift && sel.anchorId) {
        const next = new Set(sel.selectedIds)
        for (const rid of rangeIds(shownIds, sel.anchorId, id)) next.add(rid)
        sel.set(next, sel.anchorId)
        return
      }
      sel.toggle(id)
    },
    [shownIds],
  )

  // 建卡只進庫、不落白板(跟白板右鍵建卡不同),建完直接開放大編輯
  const addCardToLibrary = (md: string) => {
    const id = crypto.randomUUID()
    const now = Date.now()
    useCardStore.getState().addCardOnly({ id, md, metadata: {}, createdAt: now, updatedAt: now })
    useUiStore.getState().setFullscreenCardId(id)
  }

  return (
    <div className="cardbox-library-pane">
      <div className="cardbox-library-actionbar">
        <button
          type="button"
          className="cardbox-library-add-btn"
          onClick={() => addCardToLibrary(newCardMd())}
        >
          + Card
        </button>
        <button
          type="button"
          className="cardbox-library-add-btn is-question"
          onClick={() => addCardToLibrary(newQuestionSetMd())}
          title="建一張問題集:先列出你對這個領域的疑問,之後把回答它的卡片指進來"
        >
          + 問題集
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
      <LibrarySelectionBar visibleIds={shownIds} />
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
        <FilterBtn active={filter === 'questions'} onClick={() => setFilter('questions')}>
          問題集 ({counts.questions})
        </FilterBtn>
      </div>
      <div className="cardbox-library-hint">
        不在白板的卡片可拖到白板上;勾選多張可以一次拖、一次刪
      </div>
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
              onSelectClick={onSelectClick}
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
