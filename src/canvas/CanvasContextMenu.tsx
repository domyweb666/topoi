import { useEffect, useRef } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useCanvasContextMenu } from './canvasContextMenuStore'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSectionStore } from '../section/sectionStore'
import { SECTION_COLORS } from '../section/SectionEditor'
import { pushHistory } from '../history/historyStore'
import {
  IconAi,
  IconNote,
  IconSection,
  IconSearch,
} from '../card/icons'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { useCardContextMenu } from '../card/cardContextMenuStore'

// 白板空白處右鍵選單。位置用 fixed,世界座標已在 store 裡
//
// 為什麼跟 CardContextMenu 拆開:
// - card 選單針對單卡(刪除/染色/匯出),屬性都跟 cardId 綁
// - canvas 選單是「在這位置建什麼」,跟現有卡無關
//
// 項目對齊使用者參考圖,但 cardbox 真實能做的功能精簡;
// Sub-whiteboard / Mindmap 在 cardbox「單一無限白板」設計下不做(CLAUDE.md §0)

// 對齊 Heptabase 寬度(240 太窄,中文一行只塞 ~12 字)。建卡後進編輯,
// 高度由 CardEditor 的 auto-fit 立即貼合內容,所以 H 只是初始值。
const NEW_CARD_W = 480
const NEW_CARD_H = 320
const NEW_SECTION_W = 400
const NEW_SECTION_H = 300
const MENU_W = 220
const MENU_H = 240

type MenuItem =
  | {
      kind: 'item'
      label: string
      Icon: ComponentType<SVGProps<SVGSVGElement>>
      onClick: () => void
      hint?: string
      disabled?: boolean
    }
  | { kind: 'divider' }

export function CanvasContextMenu() {
  const open = useCanvasContextMenu((s) => s.open)
  const screenX = useCanvasContextMenu((s) => s.screenX)
  const screenY = useCanvasContextMenu((s) => s.screenY)
  const worldX = useCanvasContextMenu((s) => s.worldX)
  const worldY = useCanvasContextMenu((s) => s.worldY)
  const close = useCanvasContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onOutside = (e: MouseEvent) => {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const tid = setTimeout(() => {
      window.addEventListener('mousedown', onOutside)
      window.addEventListener('contextmenu', onOutside)
      window.addEventListener('keydown', onKey)
    }, 0)
    return () => {
      clearTimeout(tid)
      window.removeEventListener('mousedown', onOutside)
      window.removeEventListener('contextmenu', onOutside)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  // 有多選(≥2)時,右鍵空白處也視為「要操作選取範圍」→ 轉交給選中卡片選單,
  // 用任一選中卡當錨點。這樣框選完不管右鍵點在卡片或空白,都會出選中選單(對齊使用者直覺)。
  useEffect(() => {
    if (!open) return
    const sel = useSelectionStore.getState().selectedIds
    if (sel.size < 2) return
    const repId = sel.values().next().value
    if (!repId) return
    close()
    useCardContextMenu.getState().open(repId, screenX, screenY)
  }, [open, close, screenX, screenY])

  if (!open) return null

  const newCardHere = () => {
    close()
    const id = crypto.randomUUID()
    const now = Date.now()
    const card: Card = { id, md: '# ', metadata: {}, createdAt: now, updatedAt: now }
    const placement: CardPlacement = {
      cardId: id,
      x: worldX - NEW_CARD_W / 2,
      y: worldY - NEW_CARD_H / 2,
      width: NEW_CARD_W,
      height: NEW_CARD_H,
    }
    useCardStore.getState().addCard(card, placement)
    pushHistory({ kind: 'addCard', card, placement })
    useEditingStore.getState().setEditing(id)
  }

  const newSectionHere = () => {
    close()
    const id = crypto.randomUUID()
    const section = {
      id,
      label: 'Section',
      x: worldX - NEW_SECTION_W / 2,
      y: worldY - NEW_SECTION_H / 2,
      width: NEW_SECTION_W,
      height: NEW_SECTION_H,
      color: SECTION_COLORS[0],
      createdAt: Date.now(),
    }
    useSectionStore.getState().addSection(section)
    pushHistory({ kind: 'addSection', section })
  }

  const focusSearch = () => {
    close()
    const input = document.querySelector<HTMLInputElement>('.cardbox-searchbar input')
    input?.focus()
    input?.select()
  }

  const openAiPanel = () => {
    close()
    useUiStore.getState().setAiPanelOpen(true)
  }

  // hint 同時是右側快捷鍵標示:讓使用者用滑鼠點的同時學會快捷鍵
  const items: MenuItem[] = [
    { kind: 'item', label: 'Note card 新卡片', Icon: IconNote, onClick: newCardHere },
    { kind: 'item', label: 'Section', Icon: IconSection, onClick: newSectionHere, hint: 'Ctrl+G' },
    { kind: 'divider' },
    { kind: 'item', label: 'Chat AI 助理', Icon: IconAi, onClick: openAiPanel, hint: 'Ctrl+Shift+L' },
    { kind: 'item', label: '搜尋', Icon: IconSearch, onClick: focusSearch, hint: 'Ctrl+K' },
  ]

  // 視口邊界保護:超出右/下邊就往內推
  const safeX = Math.min(screenX, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(screenY, window.innerHeight - MENU_H - 8)

  return (
    <div
      ref={ref}
      className="cardbox-canvas-menu"
      style={{ left: safeX, top: safeY, width: MENU_W }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) => {
        if (it.kind === 'divider') {
          return <div key={`d${i}`} className="cardbox-canvas-menu-divider" />
        }
        const { Icon } = it
        return (
          <button
            key={it.label}
            type="button"
            className="cardbox-canvas-menu-item"
            onClick={it.onClick}
            disabled={it.disabled}
            title={it.hint}
          >
            <Icon width={16} height={16} />
            <span className="label">{it.label}</span>
            {it.hint && <span className="hint">{it.hint}</span>}
          </button>
        )
      })}
    </div>
  )
}
