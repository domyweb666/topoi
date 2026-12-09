import { useUiStore } from '../store/uiStore'

// 右側面板的切換鈕(2026-11-15 版面重排,方向 C 浮島)
//
// 卡片資訊(RightSidebar)和 AI 助理(AiAssistantPanel)佔右邊同一塊位置,一次只開一個
// (uiStore 的 setter 會把另一個關掉)。兩個面板的標題列都放這顆,看起來像同一塊面板的兩個分頁。
// 沒有把兩個元件併成一個:各自的狀態和快捷鍵都不用動。

export function RightPanelSwitch({ active }: { active: 'info' | 'ai' }) {
  return (
    <div className="cardbox-rpanel-switch" role="tablist" aria-label="右側面板">
      <button
        type="button"
        role="tab"
        aria-selected={active === 'info'}
        className={active === 'info' ? 'is-active' : ''}
        onClick={() => useUiStore.getState().setSidebarOpen(true)}
      >
        卡片資訊
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === 'ai'}
        className={active === 'ai' ? 'is-active' : ''}
        onClick={() => useUiStore.getState().setAiPanelOpen(true)}
      >
        AI 助理
      </button>
    </div>
  )
}
