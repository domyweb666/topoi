import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { useCardStore, type CardPlacement } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useLinkDraft } from '../link/linkDraft'
import { useCardContextMenu } from './cardContextMenuStore'
import { SaveIndicator } from './SaveIndicator'
import { isAiReady } from '../ai/askAi'
import { useVoiceStore } from '../voice/voiceStore'
import { IconMic } from '../app/toolbarIcons'
import {
  IconAi,
  IconChevronDown,
  IconChevronRight,
  IconConnection,
  IconFullscreen,
  IconMore,
} from './icons'

// 卡片工具列。2026-05-10 是 Heptabase 風格常駐兩群;2026-12-09 方向 A 第 5 期改成
// 選中才出現的一條浮動小工具列(理由:七、八個小圖示一直貼在卡片上緣太擠,見
// docs/uiux-redesign-2026-12-09.md 問題 4)

type Props = {
  cardId: string
  placement: CardPlacement
  centerSlot?: ReactNode
}

export function CardHeaderToolbar({ cardId, placement, centerSlot }: Props) {
  const collapsed = placement.collapsed === true

  // 卡片染色已移除工具列常駐鈕,收進「⋯ 更多」選單(CardContextMenu 內建色票)
  // 與右鍵選單,讓常駐工具列更精簡。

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
    useLinkDraft.getState().start(cardId, 'card', cx, cy)
  }

  // 語音輸入(多米 2026-10-31:麥克風放在卡片上,問 AI 左邊)。
  // 從這裡按 = 講的話進「這張卡」:正在編輯就插在游標處,沒在編輯就接在筆記區最後
  const voicePhase = useVoiceStore((s) => (s.cardId === cardId ? s.phase : 'idle'))
  const recordingHere = voicePhase === 'recording'
  const onMicClick = (e: ReactMouseEvent) => {
    e.stopPropagation()
    const voice = useVoiceStore.getState()
    if (recordingHere) void voice.stopAndTranscribe()
    else if (voice.phase === 'idle') void voice.start(cardId)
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

  // 摺疊時整張卡就是這一條:展開鈕 + 置中標題,沒有浮動工具列
  if (collapsed) {
    return (
      <div className="cardbox-card-toolbar" data-card-toolbar data-collapsed="true">
        <div className="cardbox-card-toolbar-group">
          <button
            type="button"
            tabIndex={-1}
            className="cardbox-card-toolbar-btn"
            title="展開卡片 (Ctrl+Shift+Enter)"
            aria-label="展開卡片"
            aria-expanded={false}
            onPointerDown={stop}
            onClick={onCollapseClick}
          >
            <IconChevronRight />
          </button>
        </div>
        <div className="cardbox-card-toolbar-center">{centerSlot}</div>
        {/* 右側幻影 spacer 平衡左邊展開鈕(26px),讓標題視覺置中 */}
        <div aria-hidden style={{ width: 26, height: 26, flexShrink: 0, pointerEvents: 'none' }} />
      </div>
    )
  }

  // 展開時:一條浮動小工具列(方向 A 第 5 期,對照原型 .ctool),只在選取 / 編輯中 / 鍵盤焦點在卡上時出現
  // (顯示規則在 cardToolPill.css)。分兩段:結構(摺疊、全螢幕、語音)| 內容(拉連線、問 AI、更多),
  // 最常用的拉連線與問 AI 帶字。外層那條 .cardbox-card-toolbar 照舊佔版位,卡片高度與遠景 canvas
  // 量的 header 高度(canvas/cardHeaderH.ts)都不變
  return (
    <div
      className="cardbox-card-toolbar"
      data-card-toolbar
      data-collapsed="false"
      // 鈕都是 tabIndex -1:一張卡只佔一個 Tab 停點,停在卡上按 → 才進來(useCardKeyboard)
    >
      <div className="cardbox-card-ctool" role="toolbar" aria-label="卡片動作">
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-card-toolbar-btn"
          title="摺疊只顯示標題 (Ctrl+Shift+Enter)"
          aria-label="摺疊只顯示標題"
          aria-expanded
          onPointerDown={stop}
          onClick={onCollapseClick}
        >
          <IconChevronDown />
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-card-toolbar-btn"
          title="開啟為全螢幕 (Ctrl+Enter)"
          aria-label="開啟為全螢幕"
          onPointerDown={stop}
          onClick={onFocusClick}
        >
          <IconFullscreen />
        </button>
        <button
          type="button"
          tabIndex={-1}
          className={'cardbox-card-toolbar-btn' + (recordingHere ? ' is-recording' : '')}
          title={recordingHere ? '停止並轉文字' : '語音輸入:講完自動轉成文字放進這張卡'}
          aria-label={recordingHere ? '停止錄音並轉成文字' : '語音輸入'}
          aria-pressed={recordingHere}
          onPointerDown={stop}
          onClick={onMicClick}
        >
          <IconMic width={14} height={14} />
        </button>
        <span className="cardbox-card-ctool-sep" aria-hidden />
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-card-toolbar-btn is-labeled"
          title="拖到別張卡建立連線"
          aria-label="拖到別張卡建立連線"
          data-coach="link.drag"
          onPointerDown={onConnectionDown}
        >
          <IconConnection />
          <span className="cardbox-card-ctool-label">拉連線</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-card-toolbar-btn is-labeled"
          title={aiOk ? '問 AI(以此卡為背景)' : 'AI 功能僅在 Tauri 桌面版提供'}
          aria-label="問 AI"
          onPointerDown={stop}
          onClick={onAskAi}
          disabled={!aiOk}
        >
          <IconAi />
          <span className="cardbox-card-ctool-label">問 AI</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="cardbox-card-toolbar-btn"
          title="更多動作 …"
          aria-label="更多動作"
          aria-haspopup="menu"
          onPointerDown={stop}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onMoreClick}
        >
          <IconMore />
        </button>
        <SaveIndicator cardId={cardId} />
      </div>
    </div>
  )
}
