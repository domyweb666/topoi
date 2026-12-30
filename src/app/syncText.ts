import type { SyncView } from '../persistence/syncStore'

export function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

// 設定頁那一行狀態
export function statusLine(s: SyncView): string {
  if (s.busy === 'pushing') return '正在寫進同步資料夾…'
  switch (s.phase) {
    case 'off':
      return ''
    case 'checking':
      return '正在比對…'
    case 'empty':
      return '這台還沒有卡片。'
    case 'synced': {
      const at = Math.max(s.lastPushAt ?? 0, s.lastLoadAt ?? 0)
      return at > 0 ? `已同步,上次是 ${formatWhen(at)}。` : '已同步。'
    }
    case 'local_changed':
      return '這台有新的修改,幾分鐘內或關閉藕記時會寫進去。'
    case 'remote_newer':
      return `「${s.remote?.deviceName}」有比較新的卡片,還沒載入。`
    case 'conflict':
      return `跟「${s.remote?.deviceName}」的卡片對不起來,選好之前這台的修改不會同步出去。`
    case 'downloading':
      return `「${s.remote?.deviceName}」的新版本還在下載,等雲端程式傳完。`
    case 'error':
      return s.error ?? '同步沒有成功。'
  }
}
