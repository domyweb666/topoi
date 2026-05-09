import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore, type CardPlacement } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'

// 卡片頂部工具列(階段 6 chunk A1):hover 卡片時於頂部 fade-in
// 三個圖示:v 摺疊 / ↗ focus 模式 / □ 切 sidebar
// 為什麼用 pointerdown stopPropagation:CardView 自己也綁 pointerdown 觸發拖曳/編輯,
// 工具列按鈕點擊不應該被它接管。

type Props = {
  cardId: string
  placement: CardPlacement
}

// focus 模式:目標讓此卡螢幕寬 = 視窗寬 60%
function focusZoomFor(cardWidth: number): number {
  if (typeof window === 'undefined') return 1
  const targetScreenW = window.innerWidth * 0.6
  return targetScreenW / cardWidth
}

export function CardHeaderToolbar({ cardId, placement }: Props) {
  const collapsed = placement.collapsed === true

  // 為什麼只 stopPropagation 不 preventDefault:preventDefault on pointerdown
  // 會阻止後續 click 事件,按鈕的 onClick 就不 fire 了。stopPropagation 已足夠
  // 阻止 CardView 的 onPointerDown 接到。
  const stop = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
  }

  const onCollapseClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    useCardStore.getState().setCollapsed(cardId, !collapsed)
  }

  const onFocusClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    const z = focusZoomFor(placement.width)
    useCameraStore.getState().panToWorld(cx, cy, z)
  }

  const onSidebarClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    useUiStore.getState().toggleSidebar()
  }

  return (
    <div className="cardbox-card-toolbar" data-card-toolbar>
      <button
        type="button"
        className="cardbox-card-toolbar-btn"
        title={collapsed ? '展開卡片' : '摺疊只顯示標題'}
        onPointerDown={stop}
        onClick={onCollapseClick}
      >
        {collapsed ? '›' : 'v'}
      </button>
      <button
        type="button"
        className="cardbox-card-toolbar-btn"
        title="聚焦此卡(置中放大)"
        onPointerDown={stop}
        onClick={onFocusClick}
      >
        ↗
      </button>
      <button
        type="button"
        className="cardbox-card-toolbar-btn"
        title="切換右側資訊面板 (Ctrl+\\)"
        onPointerDown={stop}
        onClick={onSidebarClick}
      >
        □
      </button>
    </div>
  )
}
