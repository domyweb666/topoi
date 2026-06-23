import { useEffect, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import {
  chooseDataFolder,
  getEffectiveDataDir,
  isUsingCustomDir,
  resetDataFolder,
} from '../persistence/dataLocation'
import { exportBackup, importBackup } from '../persistence/backup'
import { isTauri } from '../persistence/tauriEnv'
import { appConfirm } from './dialogStore'

// 需求 1 的設定面板:資料夾位置(雲端同步)+ 備份 / 還原。
// 沿用 ImportModal 的 .cardbox-import-* 樣式,維持外觀一致。

export function DataMenu() {
  const open = useUiStore((s) => s.dataMenuOpen)
  if (!open) return null
  return <DataMenuInner />
}

function DataMenuInner() {
  const setOpen = useUiStore((s) => s.setDataMenuOpen)
  const desktop = isTauri()
  const [dir, setDir] = useState(desktop ? '(載入中…)' : '(瀏覽器版無法顯示路徑)')
  const [custom, setCustom] = useState(false)
  const [busy, setBusy] = useState<null | string>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  useEffect(() => {
    if (!desktop) return
    let alive = true
    getEffectiveDataDir()
      .then((d) => {
        if (alive) {
          setDir(d)
          setCustom(isUsingCustomDir())
        }
      })
      .catch(() => alive && setDir('(讀取失敗)'))
    return () => {
      alive = false
    }
  }, [desktop])

  const onChoose = async () => {
    setBusy('choose')
    setMsg(null)
    try {
      const r = await chooseDataFolder()
      if (r.ok && r.changed) {
        setMsg('已切換,重新載入中…')
        setTimeout(() => window.location.reload(), 600)
        return
      }
      if (!r.ok && r.reason && r.reason !== '已取消') setMsg(`失敗:${r.reason}`)
      else if (r.ok && !r.changed && r.reason) setMsg(r.reason)
    } finally {
      setBusy(null)
    }
  }

  const onReset = () => {
    const r = resetDataFolder()
    if (r.changed) {
      setMsg('已改回預設位置,重新載入中…')
      setTimeout(() => window.location.reload(), 600)
    } else {
      setMsg('目前已經是預設位置')
    }
  }

  const onExport = async () => {
    setBusy('export')
    setMsg(null)
    try {
      const r = await exportBackup()
      if (r.ok) setMsg('✅ 備份已匯出')
      else if (r.reason && r.reason !== '已取消') setMsg(`失敗:${r.reason}`)
    } catch (err) {
      setMsg(`失敗:${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(null)
    }
  }

  const onImport = async () => {
    if (!(await appConfirm('匯入備份會「覆蓋」目前所有卡片與白板,確定?', { title: '還原備份', danger: true }))) return
    setBusy('import')
    setMsg(null)
    try {
      const r = await importBackup()
      if (r.ok && r.needReload) {
        setMsg('✅ 還原完成,重新載入中…')
        setTimeout(() => window.location.reload(), 600)
        return
      }
      if (!r.ok && r.reason && r.reason !== '已取消') setMsg(`失敗:${r.reason}`)
    } catch (err) {
      setMsg(`失敗:${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      className="cardbox-import-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="cardbox-import-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="cardbox-import-header">
          <span>資料與備份</span>
          <button type="button" className="cardbox-sidebar-close" onClick={() => setOpen(false)}>
            ×
          </button>
        </header>

        <div className="cardbox-import-body">
          {!desktop && (
            <p className="cardbox-import-hint">
              資料夾位置與備份還原是桌面版功能,請用 Topoi 桌面 app 操作。
            </p>
          )}

          <h4 style={{ margin: '4px 0 8px' }}>資料夾位置(雲端同步)</h4>
          <p className="cardbox-import-hint">
            把資料夾指到 Google Drive / Dropbox / OneDrive 的同步資料夾,兩台電腦開同一份、
            檔案永遠一致。換新位置時,目前資料會自動複製過去;若新位置已有資料則直接讀取。
            <br />
            提醒:同一時間只在一台電腦編輯,避免雲端同步衝突。
          </p>
          <div
            className="cardbox-import-preview-card"
            style={{ wordBreak: 'break-all', fontSize: 12 }}
          >
            目前:{dir}
            {custom ? '（自訂）' : '（預設）'}
          </div>
          <div className="cardbox-import-pick" style={{ flexDirection: 'row', gap: 8 }}>
            <button type="button" disabled={!desktop || busy !== null} onClick={onChoose}>
              {busy === 'choose' ? '處理中…' : '選擇資料夾…'}
            </button>
            <button type="button" disabled={!desktop || !custom || busy !== null} onClick={onReset}>
              改回預設
            </button>
          </div>

          <div className="cardbox-mst-divider" style={{ margin: '16px 0' }} />

          <h4 style={{ margin: '4px 0 8px' }}>備份 / 還原(單一檔案)</h4>
          <p className="cardbox-import-hint">
            匯出成一個 .zip(含卡片內文 + 白板位置 + 連結 + section),換電腦時匯入就原樣回來。
            適合離線保險或不想用雲端同步時。
          </p>
          <div className="cardbox-import-pick" style={{ flexDirection: 'row', gap: 8 }}>
            <button type="button" disabled={!desktop || busy !== null} onClick={onExport}>
              {busy === 'export' ? '匯出中…' : '匯出備份 .zip'}
            </button>
            <button type="button" disabled={!desktop || busy !== null} onClick={onImport}>
              {busy === 'import' ? '還原中…' : '匯入備份…'}
            </button>
          </div>

          {msg && (
            <p className="cardbox-import-hint" style={{ marginTop: 12, color: '#7c5cff' }}>
              {msg}
            </p>
          )}
        </div>

        <footer className="cardbox-import-footer">
          <button type="button" onClick={() => setOpen(false)}>
            關閉
          </button>
        </footer>
      </div>
    </div>
  )
}
