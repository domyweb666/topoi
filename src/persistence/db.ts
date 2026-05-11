import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'

// 2026-05-11 多米:刪掉網頁版,這個 app 就是 Tauri 桌面,儲存固定走 fsAdapter
// (寫純 markdown / index.json / snapshot PNG 到 $APPDATA/cardbox/)。
// 不再做 isTauriRuntime() 切換,也沒有 Dexie 路徑。dev 要用 `npm run tauri:dev`,
// 純瀏覽器 `npm run dev` 進來會在第一次 fs 呼叫時失敗(預期)。

// 語意搜尋 embedding(階段 4 chunk N) — adapter 內部序列化由各 adapter 決定
export type EmbeddingRow = {
  cardId: string
  vec: Float32Array
  mdHash: string
  generatedAt: number
}

import type { StorageAdapter } from './storageAdapter'
import { fsAdapter } from './fsAdapter'

// 維持 `getStorageAdapter()` 介面是因為現有大量 import 在用它;裡面已經沒有切換。
// 之後若全 codebase 都改成直接 import fsAdapter,這個函式可以刪。
export function getStorageAdapter(): Promise<StorageAdapter> {
  return Promise.resolve(fsAdapter)
}

export async function loadAll(): Promise<{
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
}> {
  return fsAdapter.loadAll()
}

export async function clearAll(): Promise<void> {
  await fsAdapter.clearAll()
}
