import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'

// 這個 app 的真相是 Tauri 桌面版,儲存走 fsAdapter(寫純 markdown / index.json /
// snapshot PNG 到 $APPDATA/cardbox/)。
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

import type { StorageAdapter } from './storageAdapter'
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

export async function loadAll(): Promise<{
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
}> {
  return pickAdapter().loadAll()
}

export async function clearAll(): Promise<void> {
  await pickAdapter().clearAll()
}
