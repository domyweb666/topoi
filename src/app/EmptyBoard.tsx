import { useCardStore } from '../store/cardStore'
import { INFO_SIDEBAR_W, useUiStore } from '../store/uiStore'
import { createCardAt } from '../card/createCard'
import { Mascot } from '../mascot/Mascot'
import { TOOLBAR_H, visibleCenterWorld } from './canvasNav'

// 白板上一張卡都沒有時的空狀態(2026-10-29)。
// 首次啟動會 seed 歡迎卡,所以平常看不到;刪光所有卡之後才會出現,
// 給一個明確的下一步,而不是一片空白。
// 外框 pointer-events: none,只有按鈕可點 —— 右鍵建卡、平移縮放照常運作。

export function EmptyBoard() {
  const empty = useCardStore((s) => s.placements.size === 0)
  const leftOpen = useUiStore((s) => s.leftPanelOpen)
  const leftW = useUiStore((s) => s.leftSidebarWidth)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)
  const aiW = useUiStore((s) => s.aiPanelWidth)
  // 卡片資訊側欄貼邊常駐(第 2 期),置中要扣掉它
  const infoOpen = useUiStore((s) => s.sidebarOpen)
  if (!empty) return null

  const newCard = () => {
    const c = visibleCenterWorld()
    createCardAt(c.x, c.y)
  }

  return (
    <div
      className="cardbox-empty-board"
      style={{ left: leftOpen ? leftW : 0, right: aiOpen ? aiW : infoOpen ? INFO_SIDEBAR_W : 0, top: TOOLBAR_H }}
    >
      <div className="cardbox-empty-board-inner">
        <Mascot action="shrug" size={200} />
        <h2>白板上還沒有卡片</h2>
        <p>一張卡寫一個想法。之後把相關的卡連起來,它們就會長成網。</p>
        <button type="button" className="ui-btn cardbox-toolbar-btn is-primary" onClick={newCard}>
          寫第一張卡
        </button>
      </div>
    </div>
  )
}
