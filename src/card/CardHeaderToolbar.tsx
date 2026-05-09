import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCardStore, type CardPlacement } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useLinkDraft } from '../link/linkDraft'
import { useCardContextMenu } from './cardContextMenuStore'
import { isAiAvailable } from '../ai/claudeBridge'
import {
  IconAi,
  IconChevronDown,
  IconChevronRight,
  IconConnection,
  IconMore,
  IconOpen,
} from './icons'

// 卡片頂部工具列(階段 6 chunk A1 / 二次重排):hover 卡片時 fade-in
// 左群:v 摺疊 / ↗ 置中放大(Open)
// 右群:⤳ 拉連線 / 💬 問 AI / ⋯ More

type Props = {
  cardId: string
  placement: CardPlacement
}

function focusZoomFor(cardWidth: number): number {
  if (typeof window === 'undefined') return 1
  const targetScreenW = window.innerWidth * 0.6
  return targetScreenW / cardWidth
}

export function CardHeaderToolbar({ cardId, placement }: Props) {
  const collapsed = placement.collapsed === true

  // pointerdown stopPropagation 阻止 CardView 接管;不 preventDefault 才不會吞 onClick
  const stop = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
  }
  const stopDiv = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
  }

  const onCollapseClick = (e: ReactMouseEvent) => {
    e.stopPropagation()
    useCardStore.getState().setCollapsed(cardId, !collapsed)
  }

  const onFocusClick = (e: ReactMouseEvent) => {
    e.stopPropagation()
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    const z = focusZoomFor(placement.width)
    useCameraStore.getState().panToWorld(cx, cy, z)
  }

  // 拉連線:用 pointerdown 啟動 link draft,後續由 InfiniteCanvas 的 window listener 接
  const onConnectionDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    useLinkDraft.getState().start(cardId, cx, cy)
  }

  const aiOk = isAiAvailable()
  const onAskAi = (e: ReactMouseEvent) => {
    e.stopPropagation()
    if (!aiOk) return
    useUiStore.getState().setAskAiCardId(cardId)
  }

  // ⋯ More 開 CardContextMenu:座標放在按鈕下方
  const onMoreClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    useCardContextMenu.getState().open(cardId, rect.left, rect.bottom + 4)
  }

  return (
    <div className="cardbox-card-toolbar" data-card-toolbar onPointerDown={stopDiv}>
      <div className="cardbox-card-toolbar-group">
        <button
          type="button"
          className="cardbox-card-toolbar-btn"
          title={collapsed ? '展開卡片 (Ctrl+Shift+Enter)' : '摺疊只顯示標題 (Ctrl+Shift+Enter)'}
          onPointerDown={stop}
          onClick={onCollapseClick}
        >
          {collapsed ? <IconChevronRight /> : <IconChevronDown />}
        </button>
        <button
          type="button"
          className="cardbox-card-toolbar-btn"
          title="聚焦此卡(置中放大)"
          onPointerDown={stop}
          onClick={onFocusClick}
        >
          <IconOpen />
        </button>
      </div>
      <div className="cardbox-card-toolbar-group">
        <button
          type="button"
          className="cardbox-card-toolbar-btn"
          title="更多動作 …"
          onPointerDown={stop}
          onClick={onMoreClick}
        >
          <IconMore />
        </button>
        <button
          type="button"
          className="cardbox-card-toolbar-btn"
          title={aiOk ? '問 AI(以此卡為背景)' : 'AI 功能僅在 Tauri 桌面版提供'}
          onPointerDown={stop}
          onClick={onAskAi}
          disabled={!aiOk}
        >
          <IconAi />
        </button>
        <button
          type="button"
          className="cardbox-card-toolbar-btn"
          title="拖到別張卡建立連線"
          onPointerDown={onConnectionDown}
        >
          <IconConnection />
        </button>
      </div>
    </div>
  )
}
