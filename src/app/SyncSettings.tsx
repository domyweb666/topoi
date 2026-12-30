import { useEffect, useState } from 'react'
import { cloudInfo, type CloudFolder } from '../persistence/cloudFolders'
import { isTauri } from '../persistence/tauriEnv'
import { syncNow } from '../persistence/syncEngine'
import { dataInCloud, disableSync, enableSync } from '../persistence/syncSetup'
import { reopenSyncPrompt, useSyncStore } from '../persistence/syncStore'
import { appConfirm } from './dialogStore'
import { statusLine } from './syncText'

// 「資料與備份」分頁最上面那段:同步資料夾。

export function SyncSettings() {
  const desktop = isTauri()
  const sync = useSyncStore()
  const [clouds, setClouds] = useState<CloudFolder[]>([])
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const enabled = sync.folder !== null

  useEffect(() => {
    if (!desktop || enabled) return
    let alive = true
    void cloudInfo(true).then((info) => alive && setClouds(info.folders))
    return () => {
      alive = false
    }
  }, [desktop, enabled])

  const run = async (fn: () => Promise<void>) => {
    setWorking(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  const enable = (path: string) =>
    run(async () => {
      if (await dataInCloud(path)) {
        const ok = await appConfirm(
          '你的卡片現在直接放在雲端資料夾裡。開始同步前,會先複製一份回這台電腦,之後都用這份。' +
            '雲端裡原本那份不會刪。其他電腦也要更新藕記、打開同步,不然會繼續改舊的那份。',
          { title: '先把卡片搬回這台電腦', confirmLabel: '搬回來並開始同步' },
        )
        if (!ok) return
      }
      if (await enableSync(path)) window.location.reload()
    })

  const pick = async () => {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const picked = await open({ directory: true, multiple: false, title: '選一個會同步到雲端的資料夾' })
    if (typeof picked === 'string') await enable(picked)
  }

  const waiting = sync.phase === 'remote_newer' || sync.phase === 'conflict'
  const busy = working || sync.busy !== null

  return (
    <>
      <h4 style={{ margin: '4px 0 8px' }}>同步資料夾</h4>
      <p className="cardbox-import-hint">
        {'幾台電腦輪流用同一份卡片。每台都選同一個雲端資料夾,藕記會把整份卡片寫進去,' +
          '另一台打開時會問你要不要換成新的。兩台都改過的話,會請你選一份。'}
      </p>

      {!enabled && (
        <div className="cardbox-import-pick" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {clouds.map((c) => (
            <button
              key={c.path}
              type="button"
              className="ui-action"
              title={c.path}
              disabled={busy}
              onClick={() => void enable(c.path)}
            >
              {/* 同一家登入兩個帳號時,只寫名字分不出來 */}
              {clouds.filter((o) => o.name === c.name).length > 1 ? `${c.name}(${c.path})` : c.name}
            </button>
          ))}
          <button type="button" className="ui-action" disabled={!desktop || busy} onClick={() => void run(pick)}>
            {working ? '處理中…' : '選其他資料夾…'}
          </button>
        </div>
      )}

      {enabled && (
        <>
          <div
            className="cardbox-import-preview-card"
            style={{ wordBreak: 'break-all', fontSize: 'var(--fs-small)' }}
          >
            {sync.folder}
          </div>
          <p className="cardbox-import-hint" role="status">
            {statusLine(sync)}
          </p>
          <div className="cardbox-import-pick" style={{ flexDirection: 'row', gap: 8 }}>
            {waiting ? (
              <button type="button" className="ui-action is-primary" disabled={busy} onClick={reopenSyncPrompt}>
                {sync.phase === 'conflict' ? '選要用哪一份…' : '載入新的…'}
              </button>
            ) : (
              <button type="button" className="ui-action" disabled={busy} onClick={() => void run(syncNow)}>
                立即同步
              </button>
            )}
            <button type="button" className="ui-action" disabled={busy} onClick={() => void run(disableSync)}>
              停止同步
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="cardbox-import-hint" role="alert" style={{ color: 'var(--ap-accent-deep)' }}>
          {error}
        </p>
      )}
      <div className="cardbox-mst-divider" style={{ margin: '16px 0', flexShrink: 0 }} />
    </>
  )
}
