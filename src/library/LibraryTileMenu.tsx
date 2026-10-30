import { useEffect, useRef } from 'react'
import { deleteCards } from '../card/deleteCards'
import { appConfirm } from '../app/dialogStore'
import { firstLineTitle } from '../card/firstLineTitle'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'

// 卡片庫 tile 的右鍵選單(2026-10-29 多米要求)。
// 在這之前庫裡的卡只能進編輯器,沒有任何地方刪得掉——卡一旦不在白板上,
// 白板的 Del 鍵與右鍵選單都碰不到它。
// 刪除走 deleteCards(刪卡唯一入口),會一併清掉連線並推 history。
// 共用 .cardbox-canvas-menu 的樣式,跟白板 / Section 的選單長一樣。

const MENU_W = 180
const MENU_H = 92

export type TileMenu = { id: string; x: number; y: number }

export function LibraryTileMenu({ menu, onClose }: { menu: TileMenu; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // 延一拍再掛:開這個選單的那次 contextmenu 事件還在冒泡,
    // 立刻掛上去會被自己的事件關掉(照 SectionContextMenu 的做法)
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
  }, [onClose])

  const openFullscreen = () => {
    onClose()
    useUiStore.getState().setFullscreenCardId(menu.id)
  }

  const remove = async () => {
    onClose()
    const card = useCardStore.getState().cards.get(menu.id)
    if (!card) return
    const title = firstLineTitle(card.md) || '(空白卡片)'
    const onBoard = useCardStore.getState().placements.has(menu.id)
    const note = onBoard ? '這張卡也會從白板上消失,連線一起清掉。' : '庫裡的卡刪掉後無法復原。'
    const ok = await appConfirm(`刪除「${title}」?\n${note}`, { title: '刪除卡片', danger: true })
    if (!ok) return
    deleteCards([menu.id])
  }

  // 視口邊界保護:貼右 / 貼下時往內推
  const safeX = Math.min(menu.x, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(menu.y, window.innerHeight - MENU_H - 8)

  return (
    <div
      ref={ref}
      className="cardbox-canvas-menu"
      style={{ left: safeX, top: safeY, width: MENU_W }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button type="button" className="cardbox-canvas-menu-item" onClick={openFullscreen}>
        <span className="label">開啟編輯</span>
      </button>
      <div className="cardbox-canvas-menu-divider" />
      <button
        type="button"
        className="cardbox-canvas-menu-item"
        onClick={() => void remove()}
        style={{ color: '#c44' }}
      >
        <span className="label">刪除卡片</span>
      </button>
    </div>
  )
}
