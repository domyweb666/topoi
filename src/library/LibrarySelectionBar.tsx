import { appConfirm } from '../app/dialogStore'
import { deleteCards } from '../card/deleteCards'
import { useCardStore } from '../store/cardStore'
import { useLibrarySelection } from './librarySelection'

// 卡片庫的批量動作列。選取 ≥1 張才出現,蓋在篩選分頁上方。
// 刪除一樣走 deleteCards(刪卡唯一入口):一次批次 mutation、一筆複合 history,
// Ctrl+Z 可以整批救回來 —— 但只救得回「白板上」那批,庫裡沒有 placement 的卡
// deleteCards 本來就不進 history,所以提示文字要照實講。
export function LibrarySelectionBar({ visibleIds }: { visibleIds: readonly string[] }) {
  const selectedIds = useLibrarySelection((s) => s.selectedIds)
  const n = selectedIds.size
  if (n === 0) return null

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id))

  const onSelectAll = () => {
    if (allVisibleSelected) useLibrarySelection.getState().clear()
    else useLibrarySelection.getState().set(visibleIds, visibleIds[visibleIds.length - 1] ?? null)
  }

  const onDelete = async () => {
    const ids = Array.from(selectedIds)
    const { placements } = useCardStore.getState()
    const onBoard = ids.filter((id) => placements.has(id)).length
    const note =
      onBoard > 0
        ? `其中 ${onBoard} 張在白板上,會一起消失,連線也清掉。`
        : '庫裡的卡刪掉後無法復原。'
    const ok = await appConfirm(`刪除選取的 ${ids.length} 張卡片?\n${note}`, {
      title: '刪除卡片',
      danger: true,
    })
    if (!ok) return
    deleteCards(ids)
    useLibrarySelection.getState().clear()
  }

  return (
    <div className="cardbox-library-selbar">
      <span className="cardbox-library-selbar-count">已選 {n} 張</span>
      <button type="button" className="cardbox-library-selbar-btn" onClick={onSelectAll}>
        {allVisibleSelected ? '取消全選' : '全選'}
      </button>
      <button
        type="button"
        className="cardbox-library-selbar-btn"
        onClick={() => useLibrarySelection.getState().clear()}
      >
        取消
      </button>
      <button
        type="button"
        className="cardbox-library-selbar-btn is-danger"
        onClick={() => void onDelete()}
      >
        刪除
      </button>
    </div>
  )
}
