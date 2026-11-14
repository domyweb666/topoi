import { deleteCards } from '../card/deleteCards'
import { useLibrarySelection } from './librarySelection'

// 卡片庫的批量動作列。選取 ≥1 張才出現,蓋在篩選分頁上方。
// 刪除一樣走 deleteCards(刪卡唯一入口):一次批次 mutation、一筆複合 history,
// Ctrl+Z 或 toast 的「復原」整批救回來,庫裡沒有 placement 的卡也進 history(2026-10-31)。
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

  // 不跳確認框(2026-10-31 刪除一致化):直接刪,toast 有「復原」
  const onDelete = () => {
    deleteCards(Array.from(selectedIds))
    useLibrarySelection.getState().clear()
  }

  return (
    <div className="cardbox-library-selbar">
      <span className="cardbox-library-selbar-count">已選 {n} 張</span>
      <button type="button" className="ui-action is-sm cardbox-library-selbar-btn" onClick={onSelectAll}>
        {allVisibleSelected ? '取消全選' : '全選'}
      </button>
      <button
        type="button"
        className="ui-action is-sm cardbox-library-selbar-btn"
        onClick={() => useLibrarySelection.getState().clear()}
      >
        取消
      </button>
      <button
        type="button"
        className="ui-action is-sm cardbox-library-selbar-btn is-danger"
        onClick={() => void onDelete()}
      >
        刪除
      </button>
    </div>
  )
}
