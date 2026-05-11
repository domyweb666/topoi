import { useEditingStore } from '../store/editingStore'
import { useSaveStateStore } from '../store/saveStateStore'

// 小存檔狀態指示燈,只在「這張卡正在編輯」+「有 dirty/saved 狀態」時顯示
// 灰點 = 未存(dirty);綠勾 = 剛存(saved,1.5s 後淡掉)
// 完全靜止(null)時不渲染,不佔位
export function SaveIndicator({ cardId }: { cardId: string }) {
  const isEditing = useEditingStore((s) => s.editingCardId === cardId)
  const state = useSaveStateStore((s) => s.state)

  if (!isEditing || state === null) return null

  if (state === 'dirty') {
    return (
      <span
        className="cardbox-save-indicator is-dirty"
        title="未存(Ctrl+S 立即存)"
        aria-label="未存"
      >
        •
      </span>
    )
  }
  return (
    <span
      className="cardbox-save-indicator is-saved"
      title="已存"
      aria-label="已存"
    >
      ✓
    </span>
  )
}
