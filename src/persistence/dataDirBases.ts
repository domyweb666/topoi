import { appDataDir, homeDir } from '@tauri-apps/api/path'

// 兩個「資料根目錄候選位置」與路徑小工具。
// 單獨一個檔是為了斷開循環引用:defaultDataDir(解析順序)要用指標檔,
// dataDirPointer(指標檔)又要知道這兩個位置在哪 —— 兩邊都只 import 這裡。

// 預設位置的家目錄子資料夾名
const HOME_SUBDIR = 'Topoi'

export function trimEnd(p: string): string {
  return p.replace(/[\\/]+$/, '')
}

export function sepOf(p: string): string {
  // 「開頭是不是 /」而非 includes('\\'):反斜線在 APFS 是合法檔名字元
  return p.startsWith('/') ? '/' : '\\'
}

export function joinPath(base: string, rel: string): string {
  const s = sepOf(base)
  return trimEnd(base) + s + rel.split('/').join(s)
}

// 新家:$HOME/Topoi。安裝 / 解除安裝 / 覆蓋升級都碰不到這裡
export async function defaultDataBase(): Promise<string> {
  // 開發用:VITE_TOPOI_HOME 指到假的家目錄,實機驗同步時不會碰到真的筆記。正式版打包時整段會拿掉
  if (import.meta.env.DEV && import.meta.env.VITE_TOPOI_HOME) {
    return joinPath(import.meta.env.VITE_TOPOI_HOME as string, HOME_SUBDIR)
  }
  return joinPath(trimEnd(await homeDir()), HOME_SUBDIR)
}

// 舊家:$APPDATA/<identifier> —— Windows 解除安裝會整包刪掉的那個
export async function legacyDataBase(): Promise<string> {
  return trimEnd(await appDataDir())
}
