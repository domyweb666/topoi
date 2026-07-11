import { useEffect, useState } from 'react'
import { BrandLockup } from './BrandLogo'
import { getEffectiveDataDir } from '../persistence/dataLocation'

// 啟動失敗畫面(H7)。以前 initApp() 一失敗就永遠停在「載入中…」,零訊息、
// 使用者只能砍進程。這裡給出口:錯誤訊息 + 資料夾路徑(常見原因是資料夾被
// 雲端同步軟體鎖住 / 權限問題)+ 重試按鈕。
export function InitErrorScreen({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  const [dataDir, setDataDir] = useState<string | null>(null)
  useEffect(() => {
    let mounted = true
    // 純顯示用:拿不到路徑(瀏覽器版沒有 Tauri path API)就不顯示,不能再炸一次
    getEffectiveDataDir()
      .then((dir) => {
        if (mounted) setDataDir(dir)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])

  return (
    <div
      id="cardbox-canvas-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        color: '#9aa0a6',
      }}
    >
      <BrandLockup size={44} />
      <span style={{ fontSize: 14, color: '#0f0f17' }}>啟動失敗</span>
      <div
        style={{
          fontSize: 12,
          maxWidth: 520,
          textAlign: 'center',
          lineHeight: 1.7,
          wordBreak: 'break-all',
          userSelect: 'text',
        }}
      >
        {message}
        {dataDir && <div style={{ marginTop: 6 }}>資料夾:{dataDir}</div>}
      </div>
      <span style={{ fontSize: 12, opacity: 0.8, maxWidth: 520, textAlign: 'center' }}>
        卡片是純文字檔,內容仍在磁碟上。常見原因:資料夾被同步軟體鎖住、權限不足。
      </span>
      <button
        type="button"
        onClick={onRetry}
        style={{
          marginTop: 8,
          padding: '6px 20px',
          fontSize: 13,
          borderRadius: 6,
          border: '1px solid #d0d0d6',
          background: '#fff',
          color: '#0f0f17',
          cursor: 'pointer',
        }}
      >
        重試
      </button>
    </div>
  )
}
