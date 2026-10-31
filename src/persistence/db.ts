// 這個 app 的真相是 Tauri 桌面版,儲存走 fsAdapter(寫純 markdown / index.json /
// embeddings.json 到資料夾的 cardbox/ 底下)。
//
// 2026-06-27 加回輕量瀏覽器 fallback:純 `npm run dev`(壓測 / 緊急預覽 / e2e)偵測
// 不到 Tauri runtime 時,改走 browserAdapter(全記憶體,不跨重整保留)。這不是要
// 復活雙軌持久化,只是讓瀏覽器版「跑得起來」。資料真相仍只在桌面版的 fs 檔。

// 語意搜尋 embedding(階段 4 chunk N) — adapter 內部序列化由各 adapter 決定
export type EmbeddingRow = {
  cardId: string
  vec: Float32Array
  mdHash: string
  generatedAt: number
}

import type { StorageAdapter, LoadAllResult } from './storageAdapter'
import { fsAdapter } from './fsAdapter'
import { browserAdapter } from './browserAdapter'
import { isTauri } from './tauriEnv'

// Tauri 桌面 → fsAdapter;純瀏覽器 → browserAdapter(記憶體 fallback)。
// 偵測一次即可(runtime 不會在執行中變),省得每次呼叫都判斷。
function pickAdapter(): StorageAdapter {
  return isTauri() ? fsAdapter : browserAdapter
}

export function getStorageAdapter(): Promise<StorageAdapter> {
  return Promise.resolve(pickAdapter())
}

// 回傳型別直接沿用 adapter 的 LoadAllResult,避免再發生「adapter 加了欄位、
// 這裡的手寫型別沒跟上」的 build 失敗(2026-07-18 踩到 readFailures/hadIndexFile)
export async function loadAll(): Promise<LoadAllResult> {
  return pickAdapter().loadAll()
}

export async function clearAll(): Promise<void> {
  await pickAdapter().clearAll()
}
