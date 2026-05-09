import {
  BaseDirectory,
  exists,
  writeTextFile,
} from '@tauri-apps/plugin-fs'
import { dexieAdapter } from './dexieAdapter'
import { fsAdapter } from './fsAdapter'

// 第一次 Tauri 啟動時:若 IndexedDB 有資料但 fs 沒有 → 把 Dexie 整批搬到檔案系統。
// 寫一個 marker `.migrated-from-dexie` 避免重跑(用戶之後手動清資料夾就可重 migrate)。
//
// 為什麼不直接「Tauri 一律重新從 Dexie 讀」:
// IndexedDB 在 Tauri webview 是支援的,但檔案系統才是「即使 app 死了仍可讀」的真相,
// 我們希望 Tauri 版的 source of truth 是 markdown 檔。

const MARKER = 'cardbox/.migrated-from-dexie'
const APPDATA = { baseDir: BaseDirectory.AppData }

export async function maybeMigrateDexieToFs(): Promise<void> {
  if (await exists(MARKER, APPDATA)) return

  // 從 Dexie 讀
  const dx = await dexieAdapter.loadAll()
  const dxEmb = await dexieAdapter.loadEmbeddings()
  const hasData =
    dx.cards.length + dx.placements.length + dx.links.length + dx.sections.length + dxEmb.length > 0

  // 不論有沒有資料都寫 marker:沒資料表示「全新環境」也算 migrated 過了
  if (hasData) {
    // 檢查 fs 那邊是不是真的空(避免覆蓋已存在的檔)
    const fsLoaded = await fsAdapter.loadAll()
    if (
      fsLoaded.cards.length === 0 &&
      fsLoaded.placements.length === 0 &&
      fsLoaded.links.length === 0 &&
      fsLoaded.sections.length === 0
    ) {
      await fsAdapter.saveCards(dx.cards, [])
      await fsAdapter.savePlacements(dx.placements, [])
      await fsAdapter.saveLinks(dx.links, [])
      await fsAdapter.saveSections(dx.sections, [])
      if (dxEmb.length) await fsAdapter.saveEmbeddings(dxEmb, [])
      console.log('[migrate] Dexie → fs 完成', {
        cards: dx.cards.length,
        placements: dx.placements.length,
        links: dx.links.length,
        sections: dx.sections.length,
        embeddings: dxEmb.length,
      })
    } else {
      console.log('[migrate] fs 已有資料,跳過 Dexie 搬遷')
    }
  }

  await writeTextFile(MARKER, String(Date.now()), APPDATA)
}
