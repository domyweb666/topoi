import { isTauri } from './tauriEnv'

// 集中「把匯出結果落地成檔案」的邏輯。
// 桌面版(Tauri WebView2)不能用 <a download> 觸發下載——會靜默無事。
// 正解:對話框 + 寫檔整段在 Rust 端完成(dialogs.rs 的 save_file_dialog 等),
// 路徑永不經過 webview——不然「任意路徑寫檔」小門會把收窄的 fs scope 重新打開
// 整顆硬碟(audit H11)。瀏覽器版才走 anchor 下載 / 資料夾選擇器 / zip。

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

// bytes 過 IPC 走 base64 字串:Array.from(bytes) 的 JSON number array 會膨脹 ~4x
// 且主執行緒 stringify 卡頓(audit M13);base64 只有 1.33x,btoa/atob 是原生速度
function bytesToB64(bytes: Uint8Array): string {
  const CHUNK = 0x8000 // String.fromCharCode 一次吃太多引數會爆 call stack,分塊餵
  let bin = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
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
    const { invoke } = await import('@tauri-apps/api/core')
    // 對話框開在 Rust 端,選到的路徑永不進 webview(audit H11)
    const saved = await invoke<boolean>('save_file_dialog', {
      defaultName,
      filters,
      contentsB64: bytesToB64(bytes),
    })
    return saved ? { ok: true } : { ok: false, reason: CANCELLED }
  } catch (err) {
    console.error('[saveSingleFile]', err)
    return { ok: false, reason: errReason(err) }
  }
}

// 同名衝突自動加 -2 / -3…(在同一批匯出內)。
// 比對用 lowercase:NTFS / APFS 預設不分大小寫,Note.md 和 note.md
// 只差大小寫時後者會無聲蓋掉前者,必須也算撞名
function dedupe(used: Set<string>, raw: string): string {
  if (!used.has(raw.toLowerCase())) {
    used.add(raw.toLowerCase())
    return raw
  }
  const dot = raw.lastIndexOf('.')
  const stem = dot === -1 ? raw : raw.slice(0, dot)
  const ext = dot === -1 ? '' : raw.slice(dot)
  let n = 2
  let candidate = `${stem}-${n}${ext}`
  while (used.has(candidate.toLowerCase())) {
    n++
    candidate = `${stem}-${n}${ext}`
  }
  used.add(candidate.toLowerCase())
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
      const { invoke } = await import('@tauri-apps/api/core')
      const used = new Set<string>()
      const payload = files.map((f) => ({ name: dedupe(used, f.name), content: f.content }))
      // 資料夾選擇 + 逐檔寫入都在 Rust 端完成(audit H11);
      // 回傳的 dir 只拿來開檔案總管,webview 拿它也寫不了檔
      const dir = await invoke<string | null>('pick_folder_write_texts', {
        title: '選擇匯出資料夾',
        files: payload,
      })
      if (dir === null) return { ok: false, count: 0, reason: CANCELLED }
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
