import { useEffect } from 'react'
import { useDialogStore } from './dialogStore'
import { useUiStore, type LeftPanelTab } from '../store/uiStore'
import { TagLibraryPane } from '../tag/TagLibraryPane'
import { CardLibraryPane } from '../library/CardLibraryPane'
import { useResizableWidth } from './useResizableWidth'
import { BrandMark } from './BrandLogo'

// 左側常駐抽屜(2026-05-10)
// 跟 Heptabase 一樣全高貼齊左邊,LeftNav 圖示列推到面板右邊
// 預設寬 360px,可拖曳右邊緣調整
export const LEFT_SIDEBAR_WIDTH = 360
const MIN_W = 240
const MAX_W = 720

export function LeftSidebar() {
  const open = useUiStore((s) => s.leftPanelOpen)
  const tab = useUiStore((s) => s.leftPanelTab)
  const setOpen = useUiStore((s) => s.setLeftPanelOpen)
  const setTab = useUiStore((s) => s.setLeftPanelTab)
  const width = useUiStore((s) => s.leftSidebarWidth)
  const setWidth = useUiStore((s) => s.setLeftSidebarWidth)
  const { onPointerDown: onResizeDown } = useResizableWidth({
    initial: width,
    min: MIN_W,
    max: MAX_W,
    side: 'left',
    onChange: setWidth,
  })

  // Esc 關閉(只在沒有右 sidebar 時生效,避免搶走右側的 Esc)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // confirm 開著時 Esc 只關 confirm,不連同側欄一起收(M25,如刪 tag 確認)
      if (useDialogStore.getState().confirms.length > 0) return
      // 編輯器內、有彈窗時不接管
      const tgt = e.target as HTMLElement | null
      if (tgt?.isContentEditable || tgt?.tagName === 'INPUT' || tgt?.tagName === 'TEXTAREA') return
      if (useUiStore.getState().sidebarOpen) return
      e.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  if (!open) return null

  return (
    <aside
      className="cardbox-left-sidebar"
      style={{ width }}
    >
      <header className="cardbox-sidebar-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: 'var(--cb-accent)', display: 'inline-flex' }}>
            <BrandMark size={18} />
          </span>
          卡片庫
        </span>
        <button
          type="button"
          className="cardbox-sidebar-close"
          onClick={() => setOpen(false)}
          title="收合(Esc)"
        >
          ‹
        </button>
      </header>
      <div
        className="cardbox-side-resize-handle cardbox-side-resize-handle-right"
        onPointerDown={onResizeDown}
        title="拖曳調整寬度"
      />
      <nav className="cardbox-sidebar-tabs">
        <TabBtn id="tags" label="標籤" active={tab} setTab={setTab} />
        <TabBtn id="library" label="所有卡片" active={tab} setTab={setTab} />
      </nav>
      <div className="cardbox-sidebar-body cardbox-left-sidebar-body">
        {tab === 'tags' && <TagLibraryPane />}
        {tab === 'library' && <CardLibraryPane />}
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
  id: LeftPanelTab
  label: string
  active: LeftPanelTab
  setTab: (t: LeftPanelTab) => void
}) {
  const isActive = active === id
  return (
    <button
      type="button"
      className={'cardbox-sidebar-tab' + (isActive ? ' is-active' : '')}
      onClick={() => setTab(id)}
    >
      {label}
    </button>
  )
}
