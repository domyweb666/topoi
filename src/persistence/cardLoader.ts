import { readTextFile } from '@tauri-apps/plugin-fs'
import { parseCardFile } from './cardFileCodec'
import { appToast } from '../app/dialogStore'
import type { Card } from '../store/cardStore'

// 從 fsAdapter.loadAll 抽出(2026-07-17,遷就 400 行上限):
// 批次並行讀 cards/*.md,加上兩道 Windows 環境差異防護。
//
// 為什麼批次並行:5000 張卡序列 Tauri IPC 一個個讀要 25-50 秒;
// 每批 BATCH 個 Promise.all,IPC 在 webview 端會 pipeline,可壓到 ~3 秒
// (2026-05-11 多米要求,原註解隨程式碼搬家)。
//
// readFailures:OneDrive「檔案隨選」的 placeholder 在離線時 readTextFile 會失敗。
// 以前只 console.error 就把卡剔除 → 卡片從畫布無聲蒸發,使用者以為資料掉了
// (檔案其實還在雲端)。現在計數回報,fsAdapter 據此警告、App 據此擋 seed。
//
// conflictCopies:同步軟體的衝突副本(<uuid>-DESKTOP-ABC.md、<uuid> (1).md)
// 檔名開頭是完整 UUID 但拖著尾巴,是既有卡的舊版拷貝;當新卡載入會變成
// 「無 placement 的幽靈卡」還會被 autosave 固化,跳過並計數。
// 注意只擋「UUID+尾巴」:seed-N(壓測)與使用者手動丟進來的 .md 照舊載入。

const UUID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const UUID_LEN = 36

function isConflictCopy(id: string): boolean {
  return id.length > UUID_LEN && UUID_PREFIX.test(id)
}

export type CardLoadResult = {
  cards: Card[]
  readFailures: number
  conflictCopies: number
}

export async function readCardFiles(
  entries: { name?: string }[],
  absPath: (rel: string) => Promise<string>,
  cardsDir: string,
): Promise<CardLoadResult> {
  const cards: Card[] = []
  let readFailures = 0
  let conflictCopies = 0
  const BATCH = 100
  for (let i = 0; i < entries.length; i += BATCH) {
    const slice = entries.slice(i, i + BATCH)
    const results = await Promise.all(
      slice.map(async (entry) => {
        const id = entry.name!.slice(0, -3)
        if (isConflictCopy(id)) {
          conflictCopies++
          return null
        }
        try {
          const raw = await readTextFile(await absPath(`${cardsDir}/${entry.name}`))
          return parseCardFile(id, raw)
        } catch (err) {
          console.error('[cardLoader] 讀卡失敗', entry.name, err)
          readFailures++
          return null
        }
      }),
    )
    for (const c of results) if (c) cards.push(c)
  }
  if (readFailures > 0) {
    appToast(
      `${readFailures} 張卡片讀取失敗(常見原因:雲端同步未完成、檔案被鎖住)。` +
        '卡片檔仍在磁碟上,請確認同步完成後重開 app。',
      'error',
    )
  }
  if (conflictCopies > 0) {
    appToast(`略過 ${conflictCopies} 個同步衝突副本檔(cards/ 內檔名帶尾碼的 .md)`, 'info')
  }
  return { cards, readFailures, conflictCopies }
}
