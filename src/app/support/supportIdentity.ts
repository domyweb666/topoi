import { isTauri } from '../../persistence/tauriEnv'
import { SupportError } from './supportApi'
import { IS_DEV_SITE, LS_PREFIX } from './supportConfig'

// 裝置代碼:官網只認這串字,掉了就找不回以前的回報,被抄走就等於別人能看對話。
//
// 桌面版由 Rust 寫成一個檔(src-tauri/src/support.rs 說明位置),不放:
//  - cardbox 資料夾:會被雲端同步、匯出備份,等於把身分抄出去
//  - localStorage:清 WebView2 資料就沒了(資料夾設定吃過這個虧,見 dataDirPointer.ts)
// 瀏覽器版只有開發時用得到,放 localStorage。

const LS_KEY = LS_PREFIX + 'token'
const VALID = /^[A-Za-z0-9_-]{32,128}$/

let cached: string | null = null
let creating: Promise<string> | null = null

async function read(): Promise<string | null> {
  if (!isTauri()) return window.localStorage.getItem(LS_KEY)
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<string | null>('support_token_load', { dev: IS_DEV_SITE })
}

async function write(token: string): Promise<void> {
  if (!isTauri()) return window.localStorage.setItem(LS_KEY, token)
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('support_token_save', { dev: IS_DEV_SITE, token })
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// 有就回,沒有回 null,不會產生
export async function existingToken(): Promise<string | null> {
  if (cached) return cached
  const saved = await read()
  cached = saved && VALID.test(saved) ? saved : null
  return cached
}

// 只在真的要傳送時叫。先存好才回:存不進去就不送,不然回覆永遠收不到
export function obtainToken(): Promise<string> {
  creating ??= (async () => {
    try {
      const have = await existingToken()
      if (have) return have
      const token = newToken()
      await write(token)
      cached = token
      return token
    } catch (err) {
      console.warn('[support] 裝置代碼讀寫失敗', err)
      throw new SupportError('這台電腦存不了支援對話的代碼，先不送出。重開藕記再試一次。', 0, 'identity')
    } finally {
      creating = null
    }
  })()
  return creating
}

// 測試用
export function forgetCachedToken(): void {
  cached = null
}
