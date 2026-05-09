import { useEffect, useMemo, useRef } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkStore } from '../link/linkStore'
import { useUiStore, type SidebarTab } from '../store/uiStore'
import { extractTags } from '../card/tags'
import { ensureTodayJournal } from '../journal/journal'

// 右側資訊面板(階段 6 chunk A3 + C2)
// 寬 320px,position fixed:不影響 InfiniteCanvas DOM 結構
// 四分頁:Backlinks / Outgoing / Tags / Journal
//
// 為什麼用 selector 取 editingCardId 而不直接 getState:
// 切換編輯卡片時 Backlinks / Outgoing 內容要跟著刷新,需要訂閱

const SIDEBAR_WIDTH = 320

// 取卡片 md 的第一行當預覽標題,截斷 maxLen 字
function previewLine(md: string, maxLen = 60): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned
}

export function RightSidebar() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const setOpen = useUiStore((s) => s.setSidebarOpen)
  const tab = useUiStore((s) => s.sidebarTab)
  const setTab = useUiStore((s) => s.setSidebarTab)

  if (!sidebarOpen) return null

  return (
    <aside
      className="cardbox-sidebar"
      style={{ width: SIDEBAR_WIDTH }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="cardbox-sidebar-header">
        <span>卡片資訊</span>
        <button
          type="button"
          className="cardbox-sidebar-close"
          onClick={() => setOpen(false)}
          title="關閉 (Ctrl+\\)"
        >
          ×
        </button>
      </header>

      <nav className="cardbox-sidebar-tabs" data-sidebar-tabs>
        <TabBtn id="backlinks" label="Backlinks" active={tab} setTab={setTab} />
        <TabBtn id="outgoing" label="Outgoing" active={tab} setTab={setTab} />
        <TabBtn id="tags" label="Tags" active={tab} setTab={setTab} />
        <TabBtn id="journal" label="Journal" active={tab} setTab={setTab} />
      </nav>

      <div className="cardbox-sidebar-body">
        {tab === 'backlinks' && <BacklinksPane direction="back" />}
        {tab === 'outgoing' && <BacklinksPane direction="out" />}
        {tab === 'tags' && <TagsPane />}
        {tab === 'journal' && <JournalPane />}
      </div>
    </aside>
  )
}

function TabBtn({
  id,
  label,
  active,
  setTab,
}: {
  id: SidebarTab
  label: string
  active: SidebarTab
  setTab: (t: SidebarTab) => void
}) {
  const isActive = active === id
  return (
    <button
      type="button"
      data-sidebar-tab={id}
      className={'cardbox-sidebar-tab' + (isActive ? ' is-active' : '')}
      onClick={() => setTab(id)}
    >
      {label}
    </button>
  )
}

// 跳到某張卡:平移到中心 + 進編輯
function jumpToCard(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  useEditingStore.getState().setEditing(cardId)
}

// ───── Backlinks / Outgoing 共用 ─────
function BacklinksPane({ direction }: { direction: 'back' | 'out' }) {
  const editingCardId = useEditingStore((s) => s.editingCardId)
  const cards = useCardStore((s) => s.cards)
  const links = useLinkStore((s) => s.links)

  const list = useMemo(() => {
    if (!editingCardId) return [] as { linkId: string; cardId: string }[]
    const out: { linkId: string; cardId: string }[] = []
    links.forEach((l) => {
      if (direction === 'back' && l.toId === editingCardId) {
        out.push({ linkId: l.id, cardId: l.fromId })
      }
      if (direction === 'out' && l.fromId === editingCardId) {
        out.push({ linkId: l.id, cardId: l.toId })
      }
    })
    return out
  }, [links, editingCardId, direction])

  if (!editingCardId) {
    return <div className="cardbox-sidebar-empty">點一張卡片進入編輯,這裡會顯示連結</div>
  }
  if (list.length === 0) {
    return (
      <div className="cardbox-sidebar-empty">
        {direction === 'back' ? '沒有卡片連到這張' : '這張卡片沒有指出去的連結'}
      </div>
    )
  }
  return (
    <section className="cardbox-sidebar-section">
      {list.map((it) => {
        const c = cards.get(it.cardId)
        if (!c) return null
        return (
          <button
            key={it.linkId}
            type="button"
            className="cardbox-sidebar-item"
            onClick={() => jumpToCard(it.cardId)}
            title={c.md}
          >
            <span className="cardbox-sidebar-item-title">
              {previewLine(c.md) || <em style={{ color: '#9b9bab' }}>(空白卡片)</em>}
            </span>
          </button>
        )
      })}
    </section>
  )
}

// ───── Tags ─────
function TagsPane() {
  const cards = useCardStore((s) => s.cards)
  const selectedTag = useUiStore((s) => s.selectedTag)
  const containerRef = useRef<HTMLDivElement>(null)

  // 聚合 tag → cardIds,每張卡的 md 變才重算(extractTags 內已 LRU)
  const aggregated = useMemo(() => {
    const map = new Map<string, string[]>()
    cards.forEach((c) => {
      const tags = extractTags(c.md)
      for (const t of tags) {
        const arr = map.get(t)
        if (arr) arr.push(c.id)
        else map.set(t, [c.id])
      }
    })
    // 排序:卡片數 desc,平手 alphabetical
    const sorted = Array.from(map.entries()).sort((a, b) => {
      if (b[1].length !== a[1].length) return b[1].length - a[1].length
      return a[0].localeCompare(b[0])
    })
    return sorted
  }, [cards])

  // selectedTag 變 → 滾到該 tag
  useEffect(() => {
    if (!selectedTag) return
    const el = containerRef.current?.querySelector<HTMLElement>(
      `[data-tag="${CSS.escape(selectedTag)}"]`,
    )
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedTag, aggregated])

  if (aggregated.length === 0) {
    return <div className="cardbox-sidebar-empty">沒有任何標籤,在卡片裡打 #標籤 試試</div>
  }

  return (
    <div ref={containerRef} className="cardbox-sidebar-tags-list">
      {aggregated.map(([tag, ids]) => (
        <TagRow key={tag} tag={tag} cardIds={ids} expanded={tag === selectedTag} />
      ))}
    </div>
  )
}

function TagRow({
  tag,
  cardIds,
  expanded,
}: {
  tag: string
  cardIds: string[]
  expanded: boolean
}) {
  const cards = useCardStore((s) => s.cards)

  return (
    <div data-tag={tag} className="cardbox-sidebar-tag-row">
      <button
        type="button"
        className={'cardbox-sidebar-tag-header' + (expanded ? ' is-expanded' : '')}
        onClick={() => useUiStore.getState().setSelectedTag(expanded ? null : tag)}
      >
        <span className="cardbox-sidebar-tag-name">#{tag}</span>
        <span className="cardbox-sidebar-tag-count">({cardIds.length})</span>
      </button>
      {expanded && (
        <div className="cardbox-sidebar-tag-cards">
          {cardIds.map((id) => {
            const c = cards.get(id)
            if (!c) return null
            return (
              <button
                key={id}
                type="button"
                className="cardbox-sidebar-item"
                onClick={() => jumpToCard(id)}
                title={c.md}
              >
                <span className="cardbox-sidebar-item-title">
                  {previewLine(c.md) || <em style={{ color: '#9b9bab' }}>(空白卡片)</em>}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ───── Journal ─────
function JournalPane() {
  const cards = useCardStore((s) => s.cards)

  const list = useMemo(() => {
    const out: { id: string; date: string; preview: string }[] = []
    cards.forEach((c) => {
      const d = c.metadata?.journal
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        out.push({ id: c.id, date: d, preview: previewLine(c.md, 80) })
      }
    })
    out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    return out
  }, [cards])

  return (
    <div>
      <div style={{ padding: '10px 14px 4px' }}>
        <button
          type="button"
          onClick={() => ensureTodayJournal()}
          className="cardbox-sidebar-today-btn"
        >
          + Today
        </button>
      </div>
      {list.length === 0 ? (
        <div className="cardbox-sidebar-empty">尚無 journal,按上方「+ Today」建立</div>
      ) : (
        <section className="cardbox-sidebar-section">
          {list.map((it) => (
            <button
              key={it.id}
              type="button"
              className="cardbox-sidebar-item"
              onClick={() => jumpToCard(it.id)}
              data-journal-date={it.date}
            >
              <span
                className="cardbox-sidebar-item-meta"
                style={{ marginRight: 8, flexShrink: 0 }}
              >
                {it.date}
              </span>
              <span className="cardbox-sidebar-item-title">
                {it.preview || <em style={{ color: '#9b9bab' }}>(空白)</em>}
              </span>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
