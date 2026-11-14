import { memo } from 'react'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { jumpToCard } from '../app/canvasNav'
import { extractCardTags } from '../card/tags'
import { readableMd } from '../card/markdown/readable'
import { previewLabel } from '../card/previewLabel'
import { LIBRARY_DRAG_MIME, LIBRARY_DRAG_IDS_MIME } from './dragToCanvas'
import { useLibrarySelection } from './librarySelection'

const PREVIEW_LEN = 200

// 行首的 markdown 記號在 tile 上只是雜訊(`- [?]` 尤其長),預覽時剝掉
function stripMarker(line: string): string {
  return line
    .replace(/^#+\s*/, '')
    .replace(/^>\s*/, '')
    .replace(/^[-*]\s+\[[ xX?]\]\s*/, '')
    .replace(/^[-*](\s+|$)/, '')
    .replace(/^\d+\.\s+/, '')
}

function previewBody(md: string): { title: string; body: string } {
  const cards = useCardStore.getState().cards
  const readable = readableMd(md, (id) => previewLabel(cards.get(id)?.md))
  const lines = readable.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return { title: '', body: '' }
  const title = stripMarker(lines[0] ?? '')
  const body = lines.slice(1).map(stripMarker).filter(Boolean).join(' · ').slice(0, PREVIEW_LEN)
  return { title, body }
}

export type TileClickMods = { ctrl: boolean; shift: boolean }

type Props = {
  id: string
  md: string
  inBoard: boolean
  onContextMenu: (x: number, y: number) => void
  // 選取相關的決策(範圍要框哪幾張)需要整份清單,留在 pane 那邊算
  onSelectClick: (id: string, mods: TileClickMods) => void
}

function LibraryTileImpl({ id, md, inBoard, onContextMenu, onSelectClick }: Props) {
  // 只訂閱「自己選沒選」:別張卡被選時這個 selector 回傳值不變,本 tile 不重 render。
  // 200 張 tile 全掛在面板上,整份 Set 訂閱會讓每次點選都重畫整片格子
  const isSelected = useLibrarySelection((s) => s.selectedIds.has(id))
  const { title, body } = previewBody(md)
  const card = useCardStore.getState().cards.get(id)
  const tags = card ? extractCardTags(card) : []

  const onClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      e.preventDefault()
      onSelectClick(id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })
      return
    }
    if (inBoard) {
      // 已在白板上:飛到該卡並進編輯(跟側欄、搜尋同一條路:canvasNav.jumpToCard)
      jumpToCard(id, false)
      return
    }
    // 庫裡卡:開全螢幕編輯器
    useUiStore.getState().setFullscreenCardId(id)
  }

  // 拖曳:拖的是選取中的卡就整批帶走(只帶還沒在白板上的),否則就這一張。
  // 庫裡的卡才可拖 —— 已經有 placement 的卡再放一次等於搬位置,那是白板的事
  const onDragStart = (e: React.DragEvent) => {
    if (inBoard) {
      e.preventDefault()
      return
    }
    const sel = useLibrarySelection.getState().selectedIds
    const { placements } = useCardStore.getState()
    const ids =
      sel.has(id) && sel.size > 1
        ? Array.from(sel).filter((cid) => !placements.has(cid))
        : [id]
    e.dataTransfer.setData(LIBRARY_DRAG_IDS_MIME, JSON.stringify(ids))
    e.dataTransfer.setData(LIBRARY_DRAG_MIME, id)
    e.dataTransfer.setData('text/plain', id)
    e.dataTransfer.effectAllowed = 'copyMove'
  }

  const cls =
    'cardbox-library-tile' +
    (inBoard ? ' is-in-board' : ' is-draggable') +
    (isSelected ? ' is-selected' : '')

  return (
    <div
      className={cls}
      data-card-id={id}
      draggable={!inBoard}
      onDragStart={onDragStart}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault()
        onContextMenu(e.clientX, e.clientY)
      }}
      title={inBoard ? '已在白板上 — 不可拖曳,點擊跳到該卡' : '點擊全螢幕編輯,或拖到白板'}
    >
      <label
        className="cardbox-library-tile-check"
        onClick={(e) => e.stopPropagation()}
        title="選取(Shift 點選一整段、Ctrl 點選加減)"
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => useLibrarySelection.getState().toggle(id)}
        />
      </label>
      <div className="cardbox-library-tile-title">
        {title || <em style={{ color: 'var(--ap-text-2)' }}>(空白卡片)</em>}
      </div>
      {body && <div className="cardbox-library-tile-body">{body}</div>}
      {tags.length > 0 && (
        <div className="cardbox-library-tile-tags">
          {tags.slice(0, 4).map((t) => (
            <span key={t} className="cardbox-library-tile-tag">
              #{t}
            </span>
          ))}
          {tags.length > 4 && (
            <span className="cardbox-library-tile-tag is-more">+{tags.length - 4}</span>
          )}
        </div>
      )}
      {inBoard && (
        <span className="cardbox-library-tile-badge">
          <span className="cardbox-library-tile-lock" aria-hidden>🔒</span>
          板上
        </span>
      )}
    </div>
  )
}

export const LibraryTile = memo(LibraryTileImpl)
