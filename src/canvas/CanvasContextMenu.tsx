import { useEffect, useRef } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useCanvasContextMenu } from './canvasContextMenuStore'
import { createCardAt, createCardWithMd } from '../card/createCard'
import { newQuestionSetMd } from '../card/questionSet'
import { newBlankCardMd } from '../card/cardTemplate'
import { useSectionStore } from '../section/sectionStore'
import { SECTION_COLORS } from '../section/sectionColors'
import { pushHistory } from '../history/historyStore'
import {
  IconAi,
  IconBlank,
  IconNote,
  IconQuestion,
  IconSection,
  IconSearch,
} from '../card/icons'
import { useUiStore } from '../store/uiStore'

// 白板空白處右鍵選單。位置用 fixed,世界座標已在 store 裡
//
// 為什麼跟 CardContextMenu 拆開:
// - card 選單針對單卡(刪除/染色/匯出),屬性都跟 cardId 綁
// - canvas 選單是「在這位置建什麼」,跟現有卡無關
//
// 項目對齊使用者參考圖,但 cardbox 真實能做的功能精簡;
// Sub-whiteboard / Mindmap 在 cardbox「單一無限白板」設計下不做(CLAUDE.md §0)

// 新卡尺寸與建卡流程在 card/createCard.ts(頂部工具列也用同一支)
const NEW_SECTION_W = 400
const NEW_SECTION_H = 300
const MENU_W = 220
const MENU_H = 312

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

  // 多選(≥2)右鍵的轉交在 InfiniteCanvas.onContextMenu 的 show 之前分流(L10),
  // 這裡不再需要「先開再關」的跨元件 effect

  if (!open) return null

  const newCardHere = () => {
    close()
    createCardAt(worldX, worldY)
  }

  // 問題集卡(2026-10-31 多米):跟新卡片同一條建卡路(可 undo、建完直接進編輯)
  const newQuestionSetHere = () => {
    close()
    createCardWithMd(worldX, worldY, newQuestionSetMd())
  }

  // 空白卡片(2026-10-31 多米):只有標題跟一段內文,沒有子彈、沒有原文區
  const newBlankCardHere = () => {
    close()
    createCardWithMd(worldX, worldY, newBlankCardMd())
  }

  const newSectionHere = () => {
    close()
    const id = crypto.randomUUID()
    const section = {
      id,
      label: '群組',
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
    { kind: 'item', label: '新卡片', Icon: IconNote, onClick: newCardHere },
    { kind: 'item', label: '問題集', Icon: IconQuestion, onClick: newQuestionSetHere },
    { kind: 'item', label: '空白卡片', Icon: IconBlank, onClick: newBlankCardHere },
    { kind: 'item', label: '群組', Icon: IconSection, onClick: newSectionHere, hint: 'Ctrl+G' },
    { kind: 'divider' },
    { kind: 'item', label: 'AI 助理', Icon: IconAi, onClick: openAiPanel, hint: 'Ctrl+Shift+L' },
    { kind: 'item', label: '搜尋', Icon: IconSearch, onClick: focusSearch, hint: 'Ctrl+K' },
  ]

  // 視口邊界保護:超出右/下邊就往內推
  const safeX = Math.min(screenX, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(screenY, window.innerHeight - MENU_H - 8)
  // 展開動畫從游標那個角長出來;被邊緣推回來的就換成靠游標的那個角
  const origin = `${safeY < screenY ? 'bottom' : 'top'} ${safeX < screenX ? 'right' : 'left'}`

  return (
    <div
      ref={ref}
      className="cardbox-canvas-menu"
      style={{ left: safeX, top: safeY, width: MENU_W, transformOrigin: origin }}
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
