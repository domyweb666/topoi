import { exists, mkdir, readTextFile, remove, writeTextFile } from '@tauri-apps/plugin-fs'
import { appDataDir } from '@tauri-apps/api/path'

// 自訂資料夾的「指標檔」(2026-07-17 Windows 環境差異掃描)。
//
// 自訂資料夾設定原本只存 localStorage(WebView2 的 user data folder),
// 磁碟清理 / 重灌 WebView2 / roaming profile 不漫遊都會把它清掉。清掉之後
// app 會靜默退回空的 %APPDATA% 預設資料夾並 seed 歡迎卡 —— 使用者看到
// 空白板 + 歡迎卡,以為多年筆記全毀(真資料其實安然躺在自訂資料夾)。
//
// 解法:設定自訂資料夾時,同步把路徑寫一份純文字指標檔到「預設資料夾」;
// 啟動時 localStorage 落空就從指標檔回填。指標檔活在預設 %APPDATA%,
// 不受 WebView2 資料清除影響。
//
// 'cardbox' 對應 fsAdapter 的 ROOT;不 import 是為了避免循環依賴
// (fsAdapter → dataDirPointer)。

const POINTER_REL = 'cardbox'
const POINTER_FILE = 'data-dir-pointer.txt'

async function pointerPaths(): Promise<{ dir: string; file: string }> {
  const base = (await appDataDir()).replace(/[\\/]+$/, '')
  const sep = base.startsWith('/') ? '/' : '\\'
  const dir = `${base}${sep}${POINTER_REL}`
  return { dir, file: `${dir}${sep}${POINTER_FILE}` }
}

// 讀指標檔;不存在 / 讀失敗 / 內容空白都回 null(啟動路徑上,絕不能 throw)
export async function readDataDirPointer(): Promise<string | null> {
  try {
    const { file } = await pointerPaths()
    if (!(await exists(file))) return null
    const text = (await readTextFile(file)).trim()
    return text.length > 0 ? text : null
  } catch {
    return null
  }
}

// 寫入失敗只警告不擋流程:指標檔是第二道保險,localStorage 本體已寫成功
export async function writeDataDirPointer(baseDir: string): Promise<void> {
  try {
    const { dir, file } = await pointerPaths()
    await mkdir(dir, { recursive: true })
    await writeTextFile(file, baseDir)
  } catch (err) {
    console.warn('[dataDirPointer] 指標檔寫入失敗(不影響切換)', err)
  }
}

export async function clearDataDirPointer(): Promise<void> {
  try {
    const { file } = await pointerPaths()
    if (await exists(file)) await remove(file)
  } catch (err) {
    console.warn('[dataDirPointer] 指標檔刪除失敗', err)
  }
}
