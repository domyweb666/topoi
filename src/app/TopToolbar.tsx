import { useUiStore } from '../store/uiStore'
import { SearchBar } from '../search/SearchBar'
import { createCardAt } from '../card/createCard'
import { IconAi, IconGear } from '../card/icons'
import { BrandMark } from './BrandLogo'
import { IconMic, IconPlus, IconSidebar, IconTimeMachine } from './toolbarIcons'
import { visibleCenterWorld } from './canvasNav'
import { openTimeMachine } from './timeMachine'
import { useVoiceStore, voiceTargetNow } from '../voice/voiceStore'

// 頂部工具列(2026-10-29 蘋果風改版)
//
// 為什麼加:以前白板上只有一個浮動搜尋框,新增卡片要先知道「右鍵空白處」,
// 卡片庫 / AI 助理要找貼邊的小 tab。常用動作集中到一條毛玻璃工具列,第一次用也看得到。
// 工具列夾在兩側面板之間(面板開著時讓位),所以不會蓋到側欄內容。

// 連按「新卡片」時每張錯開一點,不會疊成同一張
const STAGGER = 28
let staggerStep = 0

function newCardAtCenter() {
  const c = visibleCenterWorld()
  const k = staggerStep++ % 5
  createCardAt(c.x + k * STAGGER, c.y + k * STAGGER)
}

export function TopToolbar() {
  const leftOpen = useUiStore((s) => s.leftPanelOpen)
  const leftW = useUiStore((s) => s.leftSidebarWidth)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)
  const aiW = useUiStore((s) => s.aiPanelWidth)
  const recording = useVoiceStore((s) => s.phase === 'recording')

  return (
    <header
      className="cardbox-toolbar"
      style={{ left: leftOpen ? leftW : 0, right: aiOpen ? aiW : 0 }}
    >
      <div className="cardbox-toolbar-lead">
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

      <div className="cardbox-toolbar-trail">
        <button
          type="button"
          className="cardbox-toolbar-btn is-labeled"
          title="隨機翻出一張很久沒動過的卡"
          onClick={openTimeMachine}
        >
          <IconTimeMachine />
          <span>時光機</span>
        </button>
        <button
          type="button"
          className={'cardbox-toolbar-btn is-labeled' + (aiOpen ? ' is-on' : '')}
          aria-pressed={aiOpen}
          title="AI 助理(Ctrl+Shift+L)"
          onClick={() => useUiStore.getState().toggleAiPanel()}
        >
          <IconAi width={16} height={16} />
          <span>問 AI</span>
        </button>
        <button
          type="button"
          className={'cardbox-toolbar-btn' + (recording ? ' is-on' : '')}
          aria-pressed={recording}
          aria-label="語音輸入"
          title="語音輸入(Ctrl+Shift+M):沒在編輯卡片就轉成新卡,編輯中就插在游標處"
          onClick={() =>
            recording
              ? void useVoiceStore.getState().stopAndTranscribe()
              : void useVoiceStore.getState().start(voiceTargetNow())
          }
        >
          <IconMic width={17} height={17} />
        </button>
        <button
          type="button"
          className="cardbox-toolbar-btn is-primary"
          title="在畫面中央新增一張卡片"
          onClick={newCardAtCenter}
        >
          <IconPlus />
          <span>新卡片</span>
        </button>
        <button
          type="button"
          className="cardbox-toolbar-btn"
          aria-label="設定"
          title="設定"
          onClick={() => useUiStore.getState().setSettingsTab('ai')}
        >
          <IconGear width={17} height={17} />
        </button>
      </div>
    </header>
  )
}
