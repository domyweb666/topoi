import type { ComponentType, SVGProps } from 'react'
import { useUiStore, type LeftPanelTab } from '../store/uiStore'
import { useCameraStore } from '../store/cameraStore'
import { useSectionStore } from '../section/sectionStore'
import { SECTION_COLORS } from '../section/SectionEditor'
import { screenToWorld } from '../canvas/Viewport'
import { pushHistory } from '../history/historyStore'
import {
  IconSearch,
  IconTag,
  IconSection,
  IconBacklink,
  IconAi,
  IconNote,
} from '../card/icons'

// 匯入用的下箭頭圖示(沒現成的就用最簡 SVG)
function IconImport(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <path d="M12 4v11" strokeLinecap="round" />
      <path d="M7 10l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 19h14" strokeLinecap="round" />
    </svg>
  )
}

// 資料 / 備份圖示(資料夾位置 + 備份還原)
function IconData(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6" strokeLinecap="round" />
      <path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" strokeLinecap="round" />
    </svg>
  )
}

// 快捷鍵一覽的問號圖示
function IconHelp(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.2a2.7 2.7 0 0 1 5.3.7c0 1.8-2.7 2.2-2.7 3.6" strokeLinecap="round" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

// 設定齒輪圖示(設定 modal:AI 供應商等)
function IconGear(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09c0 .68.4 1.3 1.03 1.56a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.26.63.88 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// 左側垂直 icon nav。寬 48px,fixed 在最左邊
// 按鈕角色:快速切到右側 sidebar 對應分頁,或聚焦上方 SearchBar
//
// 為什麼跟 RightSidebar 互動而不是自己彈出面板:
// 已有的 backlinks/tags/journal 邏輯都在 RightSidebar,重複實作沒意義;
// 統一由 uiStore 控制 sidebarOpen + sidebarTab,點同一個 icon 二次會收起

const NAV_WIDTH = 48

type NavItem = {
  key: string
  label: string
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  onClick: () => void
  active?: boolean
}

function focusSearch(): void {
  const input = document.querySelector<HTMLInputElement>('.cardbox-searchbar input')
  input?.focus()
  input?.select()
}

// 在當前視口中央建一個 400×300 section
function newSectionAtViewportCenter(): void {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280
  const h = typeof window !== 'undefined' ? window.innerHeight : 720
  const c = screenToWorld(w / 2, h / 2, useCameraStore.getState())
  const W = 400
  const H = 300
  const id = crypto.randomUUID()
  const section = {
    id,
    label: 'Section',
    x: c.x - W / 2,
    y: c.y - H / 2,
    width: W,
    height: H,
    color: SECTION_COLORS[0],
    createdAt: Date.now(),
  }
  useSectionStore.getState().addSection(section)
  pushHistory({ kind: 'addSection', section })
}

export function LeftNav() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const sidebarTab = useUiStore((s) => s.sidebarTab)
  const leftPanelOpen = useUiStore((s) => s.leftPanelOpen)
  const leftPanelTab = useUiStore((s) => s.leftPanelTab)
  const aiPanelOpen = useUiStore((s) => s.aiPanelOpen)

  // 右側資訊 sidebar(backlinks)
  const toggleRightTab = () => {
    const ui = useUiStore.getState()
    if (ui.sidebarOpen && ui.sidebarTab === 'backlinks') {
      ui.setSidebarOpen(false)
      return
    }
    ui.setSidebarTab('backlinks')
    ui.setSidebarOpen(true)
  }

  // 左側 tag/library 面板:點同個 icon 第二次收起
  const toggleLeft = (tab: LeftPanelTab) => {
    const ui = useUiStore.getState()
    if (ui.leftPanelOpen && ui.leftPanelTab === tab) {
      ui.setLeftPanelOpen(false)
      return
    }
    ui.setLeftPanelTab(tab)
    ui.setLeftPanelOpen(true)
  }

  const items: NavItem[] = [
    {
      key: 'search',
      label: '搜尋 (Ctrl+K)',
      Icon: IconSearch,
      onClick: focusSearch,
    },
    {
      key: 'backlinks',
      label: 'Backlinks',
      Icon: IconBacklink,
      onClick: toggleRightTab,
      active: sidebarOpen && sidebarTab === 'backlinks',
    },
    {
      key: 'tags',
      label: 'Tag 庫',
      Icon: IconTag,
      onClick: () => toggleLeft('tags'),
      active: leftPanelOpen && leftPanelTab === 'tags',
    },
    {
      key: 'library',
      label: '卡片庫',
      Icon: IconNote,
      onClick: () => toggleLeft('library'),
      active: leftPanelOpen && leftPanelTab === 'library',
    },
    {
      key: 'import',
      label: '匯入卡片',
      Icon: IconImport,
      onClick: () => useUiStore.getState().setImportOpen(true),
    },
    {
      key: 'data',
      label: '資料 / 備份',
      Icon: IconData,
      onClick: () => useUiStore.getState().setSettingsTab('data'),
    },
    {
      key: 'settings',
      label: '設定(AI 供應商等)',
      Icon: IconGear,
      onClick: () => useUiStore.getState().setSettingsTab('ai'),
    },
    {
      key: 'section',
      label: '＋ Section(視口中央)',
      Icon: IconSection,
      onClick: newSectionAtViewportCenter,
    },
    {
      key: 'ai',
      label: 'AI 助理',
      Icon: IconAi,
      onClick: () => useUiStore.getState().toggleAiPanel(),
      active: aiPanelOpen,
    },
    {
      key: 'shortcuts',
      label: '快捷鍵一覽 (?)',
      Icon: IconHelp,
      onClick: () => useUiStore.getState().setShortcutsOpen(true),
    },
  ]

  // 卡片庫面板開啟時,把 icon 列推到面板右邊(對齊 Heptabase 的左側 layout)
  const leftSidebarWidth = useUiStore((s) => s.leftSidebarWidth)
  const navLeft = leftPanelOpen ? leftSidebarWidth + 8 : 12

  return (
    <nav
      className="cardbox-leftnav"
      style={{ width: NAV_WIDTH, left: navLeft }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map(({ key, label, Icon, onClick, active }) => (
        <button
          key={key}
          type="button"
          className={'cardbox-leftnav-btn' + (active ? ' is-active' : '')}
          onClick={onClick}
          title={label}
          aria-label={label}
        >
          <Icon width={18} height={18} />
        </button>
      ))}
    </nav>
  )
}
