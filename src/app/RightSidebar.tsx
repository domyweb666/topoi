import { useMemo } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkStore } from '../link/linkStore'
import { useUiStore } from '../store/uiStore'

// 右側資訊面板(階段 6 chunk A3)
// 寬 320px,position fixed:不影響 InfiniteCanvas DOM 結構
// 顯示 backlinks(指進來)+ outgoing(指出去),點項目跳轉並進編輯
//
// 為什麼用 selector 取 editingCardId 而不直接 getState:
// 切換編輯卡片時 sidebar 內容要跟著刷新,需要訂閱

const SIDEBAR_WIDTH = 320

// 取卡片 md 的第一行當預覽標題,截斷 60 字
function previewLine(md: string, maxLen = 60): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned
}

export function RightSidebar() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const setOpen = useUiStore((s) => s.setSidebarOpen)
  const editingCardId = useEditingStore((s) => s.editingCardId)
  const cards = useCardStore((s) => s.cards)
  const placements = useCardStore((s) => s.placements)
  const links = useLinkStore((s) => s.links)

  // 算 backlinks / outgoing(每次 links / editingCardId 變才重算)
  const { backlinks, outgoing } = useMemo(() => {
    if (!editingCardId) return { backlinks: [], outgoing: [] }
    const back: { id: string; cardId: string }[] = []
    const out: { id: string; cardId: string }[] = []
    links.forEach((l) => {
      if (l.toId === editingCardId) back.push({ id: l.id, cardId: l.fromId })
      if (l.fromId === editingCardId) out.push({ id: l.id, cardId: l.toId })
    })
    return { backlinks: back, outgoing: out }
  }, [links, editingCardId])

  if (!sidebarOpen) return null

  const jumpTo = (cardId: string) => {
    const p = placements.get(cardId)
    if (!p) return
    const cx = p.x + p.width / 2
    const cy = p.y + p.height / 2
    useCameraStore.getState().panToWorld(cx, cy)
    useEditingStore.getState().setEditing(cardId)
  }

  // 渲染一行:卡片預覽 + 該卡 outgoing 計數
  const renderItem = (cardId: string, key: string) => {
    const c = cards.get(cardId)
    if (!c) return null
    const outCount = Array.from(links.values()).filter((l) => l.fromId === cardId).length
    return (
      <button
        key={key}
        type="button"
        className="cardbox-sidebar-item"
        onClick={() => jumpTo(cardId)}
        title={c.md}
      >
        <span className="cardbox-sidebar-item-title">
          {previewLine(c.md) || <em style={{ color: '#9b9bab' }}>(空白卡片)</em>}
        </span>
        {outCount > 0 && <span className="cardbox-sidebar-item-meta">→{outCount}</span>}
      </button>
    )
  }

  return (
    <aside
      className="cardbox-sidebar"
      style={{ width: SIDEBAR_WIDTH }}
      // 阻止 sidebar 內的 pointerdown 被 InfiniteCanvas 接到(避免框選)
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

      {!editingCardId ? (
        <div className="cardbox-sidebar-empty">點一張卡片進入編輯,這裡會顯示反向連結</div>
      ) : (
        <>
          <section className="cardbox-sidebar-section">
            <h3>Backlinks ({backlinks.length})</h3>
            {backlinks.length === 0 ? (
              <div className="cardbox-sidebar-empty">沒有卡片連到這張</div>
            ) : (
              backlinks.map((b) => renderItem(b.cardId, b.id))
            )}
          </section>
          <section className="cardbox-sidebar-section">
            <h3>Outgoing ({outgoing.length})</h3>
            {outgoing.length === 0 ? (
              <div className="cardbox-sidebar-empty">這張卡片沒有指出去的連結</div>
            ) : (
              outgoing.map((o) => renderItem(o.cardId, o.id))
            )}
          </section>
        </>
      )}
    </aside>
  )
}
