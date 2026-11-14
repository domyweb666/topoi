import { useUiStore } from '../store/uiStore'
import { IconAi, IconQuestion, IconSection } from '../card/icons'
import { IconPlus, IconTimeMachine } from './toolbarIcons'
import { newCardAtCenter, newQuestionSetAtCenter, newSectionAtCenter } from './newCardAtCenter'
import { openTimeMachine } from './timeMachine'

// 下方工具塢(2026-11-15 版面重排,方向 C 浮島)
//
// 「往白板上放東西」和「叫東西出來」的動作集中在下方中央:新卡片、問題集、群組、時光機、問 AI。
// 以前這些在右上角的頂列裡,問題集與群組只在右鍵選單(右鍵選單不准有獨家指令)。
// 位置跟頂列一樣夾在兩側面板之間;面板改成浮動之後(第 3 片)這個讓位會拿掉。

export function BottomDock() {
  const leftOpen = useUiStore((s) => s.leftPanelOpen)
  const leftW = useUiStore((s) => s.leftSidebarWidth)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)
  const aiW = useUiStore((s) => s.aiPanelWidth)

  return (
    <div className="cardbox-dock-row" style={{ left: leftOpen ? leftW : 0, right: aiOpen ? aiW : 0 }}>
      <div className="cardbox-dock cardbox-island" role="toolbar" aria-label="白板工具">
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
          className="cardbox-toolbar-btn is-labeled is-dock-extra"
          title="建一張問題集:先列出你對這個領域的疑問,之後把回答它的卡片指進來"
          onClick={newQuestionSetAtCenter}
        >
          <IconQuestion width={16} height={16} />
          <span>問題集</span>
        </button>
        <button
          type="button"
          className="cardbox-toolbar-btn is-labeled is-dock-extra"
          title="在畫面中央建一個群組(Ctrl+G)"
          onClick={newSectionAtCenter}
        >
          <IconSection width={16} height={16} />
          <span>群組</span>
        </button>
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
      </div>
    </div>
  )
}
