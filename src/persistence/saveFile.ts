import { isTauri } from './tauriEnv'

// 集中「把匯出結果落地成檔案」的邏輯。
// 桌面版(Tauri WebView2)不能用 <a download> 觸發下載——會靜默無事。
// 正解:dialog 選位置 + Rust 小門 write_external_file 寫 bytes(繞過收窄的 fs scope,
// 跟 backup.ts 同一招)。瀏覽器版才走 anchor 下載 / 資料夾選擇器 / zip。

export type SaveResult = { ok: boolean; reason?: string }
export type FolderResult = { ok: boolean; count: number; reason?: string }
export type NamedFile = { name: string; content: string }
type Filter = { name: string; extensions: string[] }

const CANCELLED = '已取消'

// dialog / invoke 失敗(磁碟滿、唯讀、防毒攔截)一律轉成 { ok:false, reason },
// 不往上 throw——呼叫端的 toast 分支才接得住,不然又回到「按了沒反應」
function errReason(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function toBytes(data: Uint8Array | string): Uint8Array {
  return typeof data === 'string' ? new TextEncoder().encode(data) : data
}

// 瀏覽器下載:blob → 隱形 <a> 點擊
function browserDownload(bytes: Uint8Array, filename: string, mime: string): void {
  // Uint8Array<ArrayBufferLike> 與 BlobPart 在 TS lib 型別上有摩擦,明確轉一次
  const blob = new Blob([bytes as BlobPart], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 存單一檔案。桌面版跳存檔對話框選位置;瀏覽器版直接下載到「下載」資料夾。
export async function saveSingleFile(
  data: Uint8Array | string,
  defaultName: string,
  filters: Filter[],
  mime = 'application/octet-stream',
): Promise<SaveResult> {
  const bytes = toBytes(data)
  if (!isTauri()) {
    browserDownload(bytes, defaultName, mime)
    return { ok: true }
  }
  try {
    const { save } = await import('@tauri-apps/plugin-dialog')
    const { invoke } = await import('@tauri-apps/api/core')
    const path = await save({ defaultPath: defaultName, filters })
    if (!path) return { ok: false, reason: CANCELLED }
    await invoke('write_external_file', { path, contents: Array.from(bytes) })
    return { ok: true }
  } catch (err) {
    console.error('[saveSingleFile]', err)
    return { ok: false, reason: errReason(err) }
  }
}

// 同名衝突自動加 -2 / -3…(在同一批匯出內)
function dedupe(used: Set<string>, raw: string): string {
  if (!used.has(raw)) {
    used.add(raw)
    return raw
  }
  const dot = raw.lastIndexOf('.')
  const stem = dot === -1 ? raw : raw.slice(0, dot)
  const ext = dot === -1 ? '' : raw.slice(dot)
  let n = 2
  let candidate = `${stem}-${n}${ext}`
  while (used.has(candidate)) {
    n++
    candidate = `${stem}-${n}${ext}`
  }
  used.add(candidate)
  return candidate
}

// 存一整組檔案到「一個資料夾」(分別匯出:每卡一檔)。
// 桌面版選資料夾 → 逐檔寫入 → 寫完打開該資料夾;
// 瀏覽器版優先用 File System Access 目錄選擇器,沒有就退成 zip 下載。
export async function saveFilesToFolder(
  files: NamedFile[],
  suggestedZipName: string,
): Promise<FolderResult> {
  if (files.length === 0) return { ok: false, count: 0, reason: '沒有檔案可匯出' }

  if (isTauri()) {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const { invoke } = await import('@tauri-apps/api/core')
      const { join } = await import('@tauri-apps/api/path')
      const dir = await open({ directory: true, multiple: false, title: '選擇匯出資料夾' })
      if (!dir || typeof dir !== 'string') return { ok: false, count: 0, reason: CANCELLED }
      const used = new Set<string>()
      for (const f of files) {
        const name = dedupe(used, f.name)
        const path = await join(dir, name)
        const bytes = new TextEncoder().encode(f.content)
        await invoke('write_external_file', { path, contents: Array.from(bytes) })
      }
      // 寫完打開資料夾,讓使用者馬上看到檔案(避免又一次「沒反應」)
      try {
        const { open: openPath } = await import('@tauri-apps/plugin-shell')
        await openPath(dir)
      } catch {
        // 打不開資料夾不算失敗,檔案已經寫好了
      }
      return { ok: true, count: files.length }
    } catch (err) {
      console.error('[saveFilesToFolder]', err)
      return { ok: false, count: 0, reason: errReason(err) }
    }
  }

  // 瀏覽器:File System Access 目錄選擇器
  const w = window as Window & {
    showDirectoryPicker?: (opts?: {
      mode?: 'read' | 'readwrite'
    }) => Promise<FileSystemDirectoryHandle>
  }
  if (typeof w.showDirectoryPicker === 'function') {
    try {
      const dirHandle = await w.showDirectoryPicker({ mode: 'readwrite' })
      const used = new Set<string>()
      for (const f of files) {
        const name = dedupe(used, f.name)
        const fileHandle = await dirHandle.getFileHandle(name, { create: true })
        const writable = await fileHandle.createWritable()
        await writable.write(f.content)
        await writable.close()
      }
      return { ok: true, count: files.length }
    } catch (err) {
      const e = err as Error
      if (e.name === 'AbortError') return { ok: false, count: 0, reason: CANCELLED }
      console.warn('[saveFilesToFolder] showDirectoryPicker 失敗,改下載 zip', err)
    }
  }

  // zip 下載 fallback(Firefox / Safari)
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  for (const f of files) zip.file(dedupe(used, f.name), f.content)
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = suggestedZipName
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
  return { ok: true, count: files.length }
}
