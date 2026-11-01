import { useEffect, useRef, useState } from 'react'
import { useSectionContextMenu } from './sectionContextMenuStore'
import { useSectionStore } from './sectionStore'
import { useLinkStore, linksForNode } from '../link/linkStore'
import { newCardMd } from '../card/cardTemplate'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useNewCardFlash } from '../card/newCardFlash'
import { SectionEditor } from './SectionEditor'
import { SECTION_COLORS } from './sectionColors'
import { pushHistory, useHistoryStore, type HistoryAction } from '../history/historyStore'
import { IconNote, IconSection } from '../card/icons'
import { appToast } from '../app/dialogStore'

// Section 右鍵選單。位置跟著滑鼠,而不是固定在某個角落
// 跟 CanvasContextMenu / CardContextMenu 一致風格,共用 .cardbox-canvas-menu CSS

const NEW_CARD_W = 240
const NEW_CARD_H = 140
const MENU_W = 220
const MENU_H = 220

export function SectionContextMenu() {
  const open = useSectionContextMenu((s) => s.open)
  const sectionId = useSectionContextMenu((s) => s.sectionId)
  const screenX = useSectionContextMenu((s) => s.screenX)
  const screenY = useSectionContextMenu((s) => s.screenY)
  const worldX = useSectionContextMenu((s) => s.worldX)
  const worldY = useSectionContextMenu((s) => s.worldY)
  const close = useSectionContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorTarget, setEditorTarget] = useState<string | null>(null)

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

  if (!open || !sectionId) {
    if (editorOpen && editorTarget) {
      return <SectionEditor sectionId={editorTarget} onClose={() => { setEditorOpen(false); setEditorTarget(null) }} />
    }
    return null
  }

  const section = useSectionStore.getState().sections.get(sectionId)
  if (!section) return null

  const editSection = () => {
    setEditorTarget(sectionId)
    setEditorOpen(true)
    close()
  }

  const newCardInside = () => {
    close()
    const id = crypto.randomUUID()
    const now = Date.now()
    const card: Card = { id, md: newCardMd(), metadata: {}, createdAt: now, updatedAt: now }
    const placement: CardPlacement = {
      cardId: id,
      x: worldX - NEW_CARD_W / 2,
      y: worldY - NEW_CARD_H / 2,
      width: NEW_CARD_W,
      height: NEW_CARD_H,
    }
    useCardStore.getState().addCard(card, placement)
    useNewCardFlash.getState().flash([id])
    pushHistory({ kind: 'addCard', card, placement })
    useEditingStore.getState().setEditingNewCard(id)
  }

  const setColor = (c: string) => {
    useSectionStore.getState().updateSection(sectionId, { color: c })
    close()
  }

  const removeSection = () => {
    close()
    const sec = useSectionStore.getState().sections.get(sectionId)
    // 先收 section 的連線快照,再級聯清線 + 刪框,一起推 history 供整組 undo。
    // 不跳確認框(2026-10-31 刪除一致化):跟刪卡一樣直接刪,toast 有「復原」
    const affectedLinks = linksForNode(sectionId)
    useLinkStore.getState().removeLinksForSection(sectionId)
    useSectionStore.getState().removeSection(sectionId)
    if (!sec) return
    const action: HistoryAction = { kind: 'removeSection', section: sec, affectedLinks }
    pushHistory(action)
    appToast('已刪除群組(框內卡片還在)', 'info', {
      action: { label: '復原', onClick: () => void useHistoryStore.getState().undoSpecific(action) },
    })
  }

  // 視口邊界保護:超出右/下邊就往內推
  const safeX = Math.min(screenX, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(screenY, window.innerHeight - MENU_H - 8)
  // 展開動畫從游標那個角長出來;被邊緣推回來的就換成靠游標的那個角
  const origin = `${safeY < screenY ? 'bottom' : 'top'} ${safeX < screenX ? 'right' : 'left'}`

  return (
    <>
      <div
        ref={ref}
        className="cardbox-canvas-menu"
        style={{ left: safeX, top: safeY, width: MENU_W, transformOrigin: origin }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button type="button" className="cardbox-canvas-menu-item" onClick={newCardInside}>
          <IconNote width={16} height={16} />
          <span className="label">在此新增卡片</span>
        </button>
        <button type="button" className="cardbox-canvas-menu-item" onClick={editSection}>
          <IconSection width={16} height={16} />
          <span className="label">編輯群組…</span>
        </button>
        <div className="cardbox-canvas-menu-divider" />
        <div style={{ padding: '6px 10px', fontSize: 'var(--fs-caption)', color: 'var(--ap-text-2)' }}>顏色</div>
        <div style={{ display: 'flex', gap: 6, padding: '0 10px 8px' }}>
          {SECTION_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              title={c}
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                background: c,
                border: section.color === c ? '2px solid #0f0f17' : '1px solid #e8e8ed',
                cursor: 'pointer',
                padding: 0,
              }}
            />
          ))}
        </div>
        <div className="cardbox-canvas-menu-divider" />
        <button
          type="button"
          className="cardbox-canvas-menu-item"
          onClick={() => void removeSection()}
          style={{ color: 'var(--ap-danger)' }}
        >
          <span className="label">刪除群組</span>
        </button>
      </div>
      {editorOpen && editorTarget && (
        <SectionEditor sectionId={editorTarget} onClose={() => { setEditorOpen(false); setEditorTarget(null) }} />
      )}
    </>
  )
}
