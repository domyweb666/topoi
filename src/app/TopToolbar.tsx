import { useUiStore } from '../store/uiStore'
import { SearchBar } from '../search/SearchBar'
import { IconAi, IconInfo } from '../card/icons'
import { BrandMark } from './BrandLogo'
import { IconSidebar, IconTimeMachine } from './toolbarIcons'
import { ToolbarMore } from './ToolbarMore'
import { openTimeMachine } from './timeMachine'

// 頂部工具列(2026-10-29 蘋果風改版)
//
// 為什麼加:以前白板上只有一個浮動搜尋框,新增卡片要先知道「右鍵空白處」,
// 卡片庫 / AI 助理要找貼邊的小 tab。常用動作集中起來,第一次用也看得到。
// 2026-11-15 版面重排(方向 C 浮島):一整條改成三塊島。左島開卡片庫,中間搜尋,
// 右島開卡片資訊與「更多」(設定在裡面);新卡片、時光機、問 AI 搬到下方工具塢(BottomDock.tsx)。
// 面板是浮在島下面的卡(上緣在島的下方),所以三塊島不用讓位。
// 2026-12-09 方向 A 第 5 期:按鈕照用途分上下。上面是「找與探索」(搜尋、時光機、問 AI),
// 下面工具塢是「建立與縮放」。時光機、問 AI 從工具塢搬回右島:它們是去找東西,不是往白板上放東西。

export function TopToolbar() {
  const leftOpen = useUiStore((s) => s.leftPanelOpen)
  const infoOpen = useUiStore((s) => s.sidebarOpen)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)

  return (
    <header className="cardbox-toolbar">
      <div className="cardbox-toolbar-lead cardbox-island">
        <button
          type="button"
          className={'ui-btn cardbox-toolbar-btn cardbox-toolbar-sidebar' + (leftOpen ? ' is-on' : '')}
          aria-pressed={leftOpen}
          aria-label="卡片庫"
          title="卡片庫"
          onClick={() => useUiStore.getState().setLeftPanelOpen(!leftOpen)}
        >
          <IconSidebar width={18} height={18} />
        </button>
        <span className="cardbox-toolbar-brand">
          <BrandMark size={20} />
          <span>藕記</span>
        </span>
      </div>

      <SearchBar />

      <div className="cardbox-toolbar-trail cardbox-island">
        <button
          type="button"
          className="ui-btn cardbox-toolbar-btn is-labeled"
          title="隨機翻出一張很久沒動過的卡"
          data-coach="timemachine.try"
          onClick={openTimeMachine}
        >
          <IconTimeMachine />
          <span>時光機</span>
        </button>
        <button
          type="button"
          className={'ui-btn cardbox-toolbar-btn is-labeled' + (aiOpen ? ' is-on' : '')}
          aria-pressed={aiOpen}
          title="AI 助理(Ctrl+Shift+L)"
          onClick={() => useUiStore.getState().toggleAiPanel()}
        >
          <IconAi width={16} height={16} />
          <span>問 AI</span>
        </button>
        <span className="cardbox-toolbar-sep" aria-hidden />
        <button
          type="button"
          className={'ui-btn cardbox-toolbar-btn' + (infoOpen ? ' is-on' : '')}
          aria-pressed={infoOpen}
          aria-label="卡片資訊"
          title="卡片資訊:反向連結、連出去、標籤(Ctrl+\)"
          onClick={() => useUiStore.getState().toggleSidebar()}
        >
          <IconInfo width={17} height={17} />
        </button>
        <ToolbarMore />
      </div>
    </header>
  )
}
