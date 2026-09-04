import { exists, mkdir, readTextFile, remove, writeTextFile } from '@tauri-apps/plugin-fs'
import { defaultDataBase, legacyDataBase, sepOf, trimEnd } from './dataDirBases'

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

// 2026-09-04:指標檔本身也搬家了。
// 原本它跟資料一起放在 $APPDATA/<identifier>/cardbox/ —— 而那正是 Windows
// 解除安裝會整包刪掉的資料夾,「防 localStorage 被清」的救生艇跟船綁在一起,
// 真出事時一起沉(2026-09-02 覆蓋安裝事故)。現在寫到 $HOME/Topoi/cardbox/,
// 安裝程式碰不到。舊位置仍然「讀」得到,舊安裝升上來不會斷。

async function pointerFileAt(base: string): Promise<{ dir: string; file: string }> {
  const b = trimEnd(base)
  const sep = sepOf(b)
  const dir = `${b}${sep}${POINTER_REL}`
  return { dir, file: `${dir}${sep}${POINTER_FILE}` }
}

// 讀指標檔:先看新位置($HOME/Topoi),再退回舊位置($APPDATA/<identifier>)。
// 不存在 / 讀失敗 / 內容空白都回 null(啟動路徑上,絕不能 throw)
export async function readDataDirPointer(): Promise<string | null> {
  for (const base of [defaultDataBase, legacyDataBase]) {
    try {
      const { file } = await pointerFileAt(await base())
      if (!(await exists(file))) continue
      const text = (await readTextFile(file)).trim()
      if (text.length > 0) return text
    } catch {
      // 這一處讀不到就試下一處
    }
  }
  return null
}

// 寫入失敗只警告不擋流程:指標檔是第二道保險,localStorage 本體已寫成功
export async function writeDataDirPointer(baseDir: string): Promise<void> {
  try {
    const { dir, file } = await pointerFileAt(await defaultDataBase())
    await mkdir(dir, { recursive: true })
    await writeTextFile(file, baseDir)
  } catch (err) {
    console.warn('[dataDirPointer] 指標檔寫入失敗(不影響切換)', err)
  }
}

export async function clearDataDirPointer(): Promise<void> {
  // 新舊兩處都清,不然舊的那份會在下次啟動把使用者拉回已經取消的自訂資料夾
  for (const base of [defaultDataBase, legacyDataBase]) {
    try {
      const { file } = await pointerFileAt(await base())
      if (await exists(file)) await remove(file)
    } catch (err) {
      console.warn('[dataDirPointer] 指標檔刪除失敗', err)
    }
  }
}
