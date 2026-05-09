import { useState } from 'react'
import {
  exportAllCardsAsMarkdown,
  exportCardsAsPdf,
  exportCardsAsPng,
} from '../persistence/export'
import { useSelectionStore } from '../store/selectionStore'

// 左上工具列。若有多選 → 對選中的卡片操作;沒選 → 全部
export function Toolbar() {
  const [busy, setBusy] = useState<null | 'md' | 'png' | 'pdf'>(null)
  const selectedIds = useSelectionStore((s) => s.selectedIds)

  const targetIds = (): string[] | null => (selectedIds.size > 0 ? Array.from(selectedIds) : null)

  const handle = async (
    kind: 'md' | 'png' | 'pdf',
    fn: () => Promise<{ ok: boolean; count: number; reason?: string }>,
  ) => {
    if (busy) return
    setBusy(kind)
    try {
      const res = await fn()
      if (res.ok) {
        console.log(`[export ${kind}] 匯出 ${res.count} 張`)
      } else if (res.reason && res.reason !== '已取消') {
        window.alert(`匯出失敗:${res.reason}`)
      }
    } catch (err) {
      console.error('[export]', err)
      window.alert('匯出失敗,請看 console')
    } finally {
      setBusy(null)
    }
  }

  const scopeLabel = selectedIds.size > 0 ? `(選中 ${selectedIds.size})` : '(全部)'

  return (
    <div className="cardbox-toolbar">
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('md', exportAllCardsAsMarkdown)}
        title="匯出全部卡片為 .md 檔(資料夾或 zip)"
      >
        {busy === 'md' ? '匯出中…' : '📥 .md'}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('png', () => exportCardsAsPng(targetIds()))}
        title={`匯出${scopeLabel}為 PNG`}
      >
        {busy === 'png' ? '匯出中…' : `🖼 PNG ${scopeLabel}`}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('pdf', () => exportCardsAsPdf(targetIds()))}
        title={`匯出${scopeLabel}為 PDF(一卡一頁)`}
      >
        {busy === 'pdf' ? '匯出中…' : `📄 PDF ${scopeLabel}`}
      </button>
    </div>
  )
}
