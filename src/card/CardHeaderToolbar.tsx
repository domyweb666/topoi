import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { useCardStore, type CardPlacement } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useLinkDraft } from '../link/linkDraft'
import { useCardContextMenu } from './cardContextMenuStore'
import { SaveIndicator } from './SaveIndicator'
import { isAiReady } from '../ai/askAi'
import { ColorSwatchRow } from './cardColors'
import {
  IconAi,
  IconChevronDown,
  IconChevronRight,
  IconConnection,
  IconFullscreen,
  IconMore,
  IconPalette,
} from './icons'

// Heptabase 風格常駐工具列(2026-05-10 重排)
// 左群:摺疊 / 全螢幕 — 結構性操作
// 右群:Ask AI / More / Connection — 內容操作(評論收進 More 選單)

type Props = {
  cardId: string
  placement: CardPlacement
  centerSlot?: ReactNode
}

export function CardHeaderToolbar({ cardId, placement, centerSlot }: Props) {
  const collapsed = placement.collapsed === true

  // 快速染色 popover(原本只能右鍵 → 選單 → 色點,拉到工具列少一層)
  const [colorOpen, setColorOpen] = useState(false)
  const colorRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!colorOpen) return
    const onOutside = (e: MouseEvent) => {
      if (!colorRef.current) return
      if (!colorRef.current.contains(e.target as Node)) setColorOpen(false)
    }
    const tid = setTimeout(() => window.addEventListener('mousedown', onOutside), 0)
    return () => {
      clearTimeout(tid)
      window.removeEventListener('mousedown', onOutside)
    }
  }, [colorOpen])

  const currentColor =
    (useCardStore.getState().cards.get(cardId)?.metadata['color'] as string | undefined) ?? null
  const onPickColor = (c: string | null) => {
    useCardStore.getState().setMetadata(cardId, { color: c })
    setColorOpen(false)
  }

  // 按鈕個別 stopPropagation 阻止 CardView 接管;
  // toolbar 容器本身「不」stopPropagation,讓空白處能落下成 CardView drag(對齊 Heptabase 標題列拖曳)
  // 編輯中也允許拖,CardView 偵測 target 在 [data-card-toolbar] 裡時會繞開「編輯中不拖」的閘
  const stop = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
  }

  const onCollapseClick = (e: ReactMouseEvent) => {
    e.stopPropagation()
    useCardStore.getState().setCollapsed(cardId, !collapsed)
  }

  const onFocusClick = (e: ReactMouseEvent) => {
    e.stopPropagation()
    useUiStore.getState().setFullscreenCardId(cardId)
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

  const aiOk = isAiReady()
  const onAskAi = (e: ReactMouseEvent) => {
    e.stopPropagation()
    if (!aiOk) return
    useUiStore.getState().setAskAiCardId(cardId)
  }

  // ⋯ More 開 CardContextMenu:座標放在按鈕下方
  // 注意:More 在右群,選單往左展才不會被視窗右邊吃掉(MENU_W ≈ 240)
  // toggle 行為:選單已是這張卡的就關;否則開
  // (避免「點關閉」時又被 onMouseDown→close→onClick→open 重新打開)
  const onMoreClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const menu = useCardContextMenu.getState()
    if (menu.cardId === cardId) {
      menu.close()
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    menu.open(cardId, rect.right - 240, rect.bottom + 4)
  }

  return (
    <div
      className="cardbox-card-toolbar"
      data-card-toolbar
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      {/* 左組:結構性操作 */}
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
        {!collapsed && (
          <button
            type="button"
            className="cardbox-card-toolbar-btn"
            title="開啟為全螢幕 (Ctrl+Enter)"
            onPointerDown={stop}
            onClick={onFocusClick}
          >
            <IconFullscreen />
          </button>
        )}
      </div>

      {/* 中段:摺疊時顯示標題,展開時為空 */}
      <div className="cardbox-card-toolbar-center">{centerSlot}</div>

      {/* 摺疊時:右側放幻影 spacer 平衡左邊展開鈕(26px),讓標題視覺置中 */}
      {collapsed && (
        <div
          aria-hidden
          style={{ width: 26, height: 26, flexShrink: 0, pointerEvents: 'none' }}
        />
      )}

      {/* 右組:內容操作(摺疊時不顯示,讓 pill 只剩最左邊展開鈕 + 標題) */}
      {!collapsed && (
        <div className="cardbox-card-toolbar-group">
          <SaveIndicator cardId={cardId} />
          <div ref={colorRef} className="cardbox-card-toolbar-color">
            <button
              type="button"
              className="cardbox-card-toolbar-btn"
              title="卡片色彩"
              onPointerDown={stop}
              onClick={(e) => {
                e.stopPropagation()
                setColorOpen((v) => !v)
              }}
            >
              <IconPalette />
            </button>
            {colorOpen && (
              <div
                className="cardbox-card-toolbar-color-pop"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <ColorSwatchRow
                  className="cardbox-mst-colors"
                  current={currentColor}
                  onPick={onPickColor}
                />
              </div>
            )}
          </div>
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
            title="更多動作 …"
            onPointerDown={stop}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onMoreClick}
          >
            <IconMore />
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
      )}
    </div>
  )
}
