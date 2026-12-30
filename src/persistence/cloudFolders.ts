import { invoke } from '@tauri-apps/api/core'

// 這台電腦的名稱與已經裝好的雲端資料夾(Rust 端 cloud_folders.rs 負責找)。
// 藕記不接任何一家雲端的 API:只要那家的桌面程式會在硬碟上長出一個資料夾就能用。

export type CloudFolder = { name: string; path: string }
export type CloudInfo = { deviceName: string; folders: CloudFolder[] }

let cached: Promise<CloudInfo> | null = null

export function cloudInfo(refresh = false): Promise<CloudInfo> {
  if (!cached || refresh) {
    cached = invoke<CloudInfo>('cloud_folders').catch((err: unknown) => {
      console.warn('[sync] 找不到雲端資料夾清單', err)
      cached = null
      return { deviceName: '另一台電腦', folders: [] }
    })
  }
  return cached
}
