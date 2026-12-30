import { backupDataNow, cardboxPath, flushEmbeddingsNow, flushIndexNow, ROOT } from './fsAdapter'
import { clearAll } from './db'
import { flushNow, startAutosave, stopAutosave } from './autosave'
import { stopBackgroundEmbedding } from '../search/semantic'
import { writeTextFileAtomic } from './atomicWrite'

// 用另一份完整資料換掉這台的(匯入備份、載入同步版本共用,2026-12-30 從 backup.ts 抽出)。
// 順序是刻意的(H6):內容先全部解進記憶體 → 整包備份成功 → 才動現有資料。
// 呼叫端拿到 'done' 或 'broken' 都必須 reload:磁碟已經換過,記憶體還是舊的。

export type NewData = {
  cards: { name: string; text: string }[]
  indexText: string | null
  embText: string | null
}

export async function replaceAllData(
  data: NewData,
  backupLabel: string,
): Promise<'done' | 'backup_failed' | 'broken'> {
  // 停掉所有背景寫入者再動磁碟:clearAll 之後記憶體 indexCache 是空的,
  // 放任 autosave / 背景 embedding 排 index 寫入,會用空資料覆寫剛還原好的 index.json。
  // flushNow 先走(讓備份收到最新狀態),flushIndexNow 等掉 in-flight 的寫入
  await flushNow()
  stopAutosave()
  stopBackgroundEmbedding()
  await flushIndexNow()
  await flushEmbeddingsNow()

  // 「先刪後寫」唯一的復原點。備不成就不清
  if ((await backupDataNow(backupLabel)) === null) {
    startAutosave() // 中止,恢復正常寫入
    return 'backup_failed'
  }

  try {
    await clearAll()
    for (const c of data.cards) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/cards/${c.name}`), c.text)
    }
    if (data.indexText !== null) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/index.json`), data.indexText)
    }
    if (data.embText !== null) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/embeddings.json`), data.embText)
    }
    return 'done'
  } catch (err) {
    // 過了 clearAll 就沒有回頭路:完整舊資料在 cardbox/backups/<label>-*
    console.error('[replaceData] 寫檔中途失敗', err)
    return 'broken'
  }
}
