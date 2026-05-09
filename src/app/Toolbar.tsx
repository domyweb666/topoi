import { useState } from 'react'
import { exportAllCardsAsMarkdown } from '../persistence/export'

// 左上工具列。階段 5 開始放工具按鈕(目前只有匯出)
export function Toolbar() {
  const [busy, setBusy] = useState(false)

  const onExport = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await exportAllCardsAsMarkdown()
      if (res.ok) {
        // 用 console 不打擾使用者(成功本身就是檔案下載/寫入)
        console.log(`[export] 匯出 ${res.count} 張卡片`)
      } else if (res.reason && res.reason !== '已取消') {
        window.alert(`匯出失敗:${res.reason}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cardbox-toolbar">
      <button
        type="button"
        disabled={busy}
        onClick={onExport}
        title="把所有卡片匯出成 .md 檔(資料夾或 zip)"
      >
        {busy ? '匯出中…' : '📥 匯出 .md'}
      </button>
    </div>
  )
}
