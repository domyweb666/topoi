import { useUiStore } from '../store/uiStore'
import { SearchBar } from '../search/SearchBar'
import { IconGear, IconInfo } from '../card/icons'
import { BrandMark } from './BrandLogo'
import { IconSidebar } from './toolbarIcons'
import { ToolbarMore } from './ToolbarMore'

// 頂部工具列(2026-10-29 蘋果風改版)
//
// 為什麼加:以前白板上只有一個浮動搜尋框,新增卡片要先知道「右鍵空白處」,
// 卡片庫 / AI 助理要找貼邊的小 tab。常用動作集中起來,第一次用也看得到。
// 2026-11-15 版面重排(方向 C 浮島):一整條改成三塊島。左島開卡片庫,中間搜尋,
// 右島開卡片資訊與設定;新卡片、時光機、問 AI 搬到下方工具塢(BottomDock.tsx)。
// 夾在兩側面板之間(面板開著時讓位),所以不會蓋到側欄內容。

export function TopToolbar() {
  const leftOpen = useUiStore((s) => s.leftPanelOpen)
  const leftW = useUiStore((s) => s.leftSidebarWidth)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)
  const aiW = useUiStore((s) => s.aiPanelWidth)
  const infoOpen = useUiStore((s) => s.sidebarOpen)

  return (
    <header
      className="cardbox-toolbar"
      style={{ left: leftOpen ? leftW : 0, right: aiOpen ? aiW : 0 }}
    >
      <div className="cardbox-toolbar-lead cardbox-island">
        {!leftOpen && (
          <button
            type="button"
            className="cardbox-toolbar-btn cardbox-toolbar-sidebar"
            aria-label="開啟卡片庫"
            title="卡片庫"
            onClick={() => useUiStore.getState().setLeftPanelOpen(true)}
          >
            <IconSidebar width={18} height={18} />
          </button>
        )}
        <span className="cardbox-toolbar-brand">
          <BrandMark size={20} />
          <span>藕記</span>
        </span>
      </div>

      <SearchBar />

      <div className="cardbox-toolbar-trail cardbox-island">
        <button
          type="button"
          className={'cardbox-toolbar-btn' + (infoOpen ? ' is-on' : '')}
          aria-pressed={infoOpen}
          aria-label="卡片資訊"
          title="卡片資訊:反向連結、連出去、標籤(Ctrl+\)"
          onClick={() => useUiStore.getState().toggleSidebar()}
        >
          <IconInfo width={17} height={17} />
        </button>
        <button
          type="button"
          className="cardbox-toolbar-btn is-overflowable"
          aria-label="設定"
          title="設定"
          onClick={() => useUiStore.getState().setSettingsTab('ai')}
        >
          <IconGear width={17} height={17} />
        </button>
        <ToolbarMore />
      </div>
    </header>
  )
}
