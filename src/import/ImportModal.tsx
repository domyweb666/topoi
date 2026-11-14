import { useEffect, useRef, useState } from 'react'
import { useDialogStore } from '../app/dialogStore'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import {
  parseFiles,
  parseFolder,
  parseHeptabaseOrObsidian,
  parsePastedMarkdown,
  type ParseOutput,
} from './parsers'
import { finalizeImport, type FinalizedImport } from './dedupeAndReport'

// 匯入卡片 modal — 4 種來源,匯入後只進卡片庫不放白板
//
// 為什麼預覽再確認:
// 折舊資料夾可能含上千個 .md,先 preview「會匯入幾張、第一張長什麼樣」,
// 使用者按確認才呼叫 addManyCards。失誤可控

type Tab = 'paste' | 'files' | 'folder' | 'vault'

export function ImportModal() {
  const open = useUiStore((s) => s.importOpen)
  if (!open) return null
  // 用 inner 元件 mount/unmount 自動清狀態,避免在 effect 裡 setState
  return <ImportModalInner />
}

function ImportModalInner() {
  const setOpen = useUiStore((s) => s.setImportOpen)
  const setLeftPanelOpen = useUiStore((s) => s.setLeftPanelOpen)
  const setLeftPanelTab = useUiStore((s) => s.setLeftPanelTab)
  const [tab, setTab] = useState<Tab>('paste')
  const [pasted, setPasted] = useState('')
  const [pathAsTag, setPathAsTag] = useState(true)
  const [preview, setPreview] = useState<FinalizedImport | null>(null)
  const [busy, setBusy] = useState(false)
  const filesInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const vaultInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // confirm 開著時 Esc 只關 confirm,不連同匯入 modal 一起關(M25)
        if (useDialogStore.getState().confirms.length > 0) return
        e.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  const doPreview = async () => {
    setBusy(true)
    try {
      let out: ParseOutput = { cards: [], warnings: [] }
      if (tab === 'paste') {
        out = parsePastedMarkdown(pasted)
      } else if (tab === 'files') {
        const fs = filesInputRef.current?.files
        if (fs) out = await parseFiles(Array.from(fs))
      } else if (tab === 'folder') {
        const fs = folderInputRef.current?.files
        if (fs) out = await parseFolder(fs, { pathAsTag })
      } else if (tab === 'vault') {
        const fs = vaultInputRef.current?.files
        if (fs) out = await parseHeptabaseOrObsidian(fs, { pathAsTag })
      }
      // 去重(跟現有卡 + 同批)+ 過濾空白,產出報告
      const existing = useCardStore.getState().cards.values()
      setPreview(finalizeImport(out.cards, out.warnings, existing))
    } finally {
      setBusy(false)
    }
  }

  const doImport = () => {
    if (!preview || preview.cards.length === 0) return
    useCardStore.getState().addManyCards(preview.cards)
    setOpen(false)
    // 匯完直接打開卡片庫,讓使用者立刻看見成果並能拖到白板
    setLeftPanelTab('library')
    setLeftPanelOpen(true)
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
          <span>匯入卡片(只進卡片庫)</span>
          <button type="button" className="cardbox-sidebar-close" onClick={() => setOpen(false)}>
            ×
          </button>
        </header>
        <nav className="cardbox-import-tabs">
          <ImportTabBtn id="paste" cur={tab} setTab={setTab}>
            貼上 Markdown
          </ImportTabBtn>
          <ImportTabBtn id="files" cur={tab} setTab={setTab}>
            選 .md 檔
          </ImportTabBtn>
          <ImportTabBtn id="folder" cur={tab} setTab={setTab}>
            整個資料夾
          </ImportTabBtn>
          <ImportTabBtn id="vault" cur={tab} setTab={setTab}>
            Heptabase / Obsidian
            <span className="cardbox-import-experimental">實驗</span>
          </ImportTabBtn>
        </nav>

        <div className="cardbox-import-body">
          {tab === 'paste' && (
            <>
              <p className="cardbox-import-hint">
                用 <code>---</code> 分隔線拆卡;沒有的話以 <code>#</code> 標題切;都沒有就整段一張卡。
              </p>
              <textarea
                className="cardbox-import-textarea"
                placeholder="把 markdown 貼進這裡…"
                value={pasted}
                onChange={(e) => {
                  setPasted(e.target.value)
                  setPreview(null)
                }}
              />
            </>
          )}
          {tab === 'files' && (
            <div className="cardbox-import-pick">
              <input
                ref={filesInputRef}
                type="file"
                accept=".md,.markdown,.txt"
                multiple
                onChange={() => setPreview(null)}
              />
              <p className="cardbox-import-hint">每個檔變一張卡。沒有 # 標題的會用檔名當 H1。</p>
            </div>
          )}
          {tab === 'folder' && (
            <div className="cardbox-import-pick">
              <input
                ref={folderInputRef}
                type="file"
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                multiple
                onChange={() => setPreview(null)}
              />
              <label className="cardbox-import-checkbox">
                <input
                  type="checkbox"
                  checked={pathAsTag}
                  onChange={(e) => {
                    setPathAsTag(e.target.checked)
                    setPreview(null)
                  }}
                />
                把子資料夾路徑當 tag 加到 md 末尾
              </label>
            </div>
          )}
          {tab === 'vault' && (
            <div className="cardbox-import-pick">
              <p className="cardbox-import-hint">
                請先把 Heptabase 匯出的 zip 解壓,或選 Obsidian vault 資料夾。
                目前只解析 .md 檔,Heptabase 的白板位置 / 連線資訊還沒支援。
              </p>
              <input
                ref={vaultInputRef}
                type="file"
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                multiple
                onChange={() => setPreview(null)}
              />
              <label className="cardbox-import-checkbox">
                <input
                  type="checkbox"
                  checked={pathAsTag}
                  onChange={(e) => {
                    setPathAsTag(e.target.checked)
                    setPreview(null)
                  }}
                />
                把資料夾路徑當 tag
              </label>
            </div>
          )}

          {preview && (
            <div className="cardbox-import-preview">
              <h4>會匯入 {preview.report.toImport} 張卡</h4>
              <div className="cardbox-import-report">
                {preview.report.duplicates > 0 && (
                  <span className="cardbox-import-chip">重複略過 {preview.report.duplicates}</span>
                )}
                {preview.report.empties > 0 && (
                  <span className="cardbox-import-chip">空白略過 {preview.report.empties}</span>
                )}
                {preview.report.warnings > 0 && (
                  <span className="cardbox-import-chip warn">編碼警告 {preview.report.warnings}</span>
                )}
              </div>
              {preview.report.records.length > 0 && (
                <details className="cardbox-import-report-details">
                  <summary>看略過 / 警告明細({preview.report.records.length})</summary>
                  <ul>
                    {preview.report.records.map((r, i) => (
                      <li key={i}>
                        <b>{r.name}</b> — {r.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {preview.cards.length > 0 && (
                <div className="cardbox-import-preview-card">
                  <div className="cardbox-import-preview-label">第一張預覽:</div>
                  <pre>{preview.cards[0]?.md.slice(0, 400)}</pre>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="cardbox-import-footer">
          <button type="button" className="ui-action" onClick={() => setOpen(false)}>
            取消
          </button>
          <button type="button" className="ui-action" onClick={doPreview} disabled={busy}>
            {busy ? '解析中…' : '預覽'}
          </button>
          <button
            type="button"
            className="ui-action is-primary"
            disabled={!preview || preview.cards.length === 0}
            onClick={doImport}
          >
            匯入到卡片庫
          </button>
        </footer>
      </div>
    </div>
  )
}

function ImportTabBtn({
  id,
  cur,
  setTab,
  children,
}: {
  id: Tab
  cur: Tab
  setTab: (t: Tab) => void
  children: React.ReactNode
}) {
  const isActive = id === cur
  return (
    <button
      type="button"
      className={'cardbox-sidebar-tab' + (isActive ? ' is-active' : '')}
      onClick={() => setTab(id)}
    >
      {children}
    </button>
  )
}
