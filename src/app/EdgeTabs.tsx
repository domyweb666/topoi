import { useUiStore } from '../store/uiStore'

// 左 / 右側貼邊的小 tab。對應 panel 收起時才顯示;點一下展開該 panel
//
// 為什麼不用 Heptabase 風格的整條左 nav:多米偏好極簡 — 平常白板乾乾淨淨,
// 需要才呼出。tab 設計成細而淡(8px 寬、6% 透明色),不搶白板視覺
//
// 跟 TopBar 的差別:那個是 hover trigger 容易誤觸,這個是「明確點擊」才開,符合 cardbox
// 「白板是主角」的設計取捨

export function LeftEdgeTab() {
  const open = useUiStore((s) => s.leftPanelOpen)
  if (open) return null
  return (
    <button
      type="button"
      className="cardbox-edge-tab cardbox-edge-tab-left"
      title="開卡片庫"
      onClick={() => useUiStore.getState().setLeftPanelOpen(true)}
    >
      <span className="cardbox-edge-tab-arrow">›</span>
    </button>
  )
}

export function RightEdgeTab() {
  const open = useUiStore((s) => s.aiPanelOpen)
  if (open) return null
  return (
    <button
      type="button"
      className="cardbox-edge-tab cardbox-edge-tab-right"
      title="開 AI 助理"
      onClick={() => useUiStore.getState().setAiPanelOpen(true)}
    >
      <span className="cardbox-edge-tab-arrow">‹</span>
    </button>
  )
}
