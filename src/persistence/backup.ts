import { backupDataNow, cardboxPath, flushEmbeddingsNow, flushIndexNow, ROOT } from './fsAdapter'
import { clearAll } from './db'
import { isTauri } from './tauriEnv'
import { flushNow, startAutosave, stopAutosave } from './autosave'
import { stopBackgroundEmbedding } from '../search/semantic'
import { writeTextFileAtomic } from './atomicWrite'
import { b64ToBytes, saveSingleFile } from './saveFile'

// 需求 1(備份 / 還原):把整份資料(cards/*.md + index.json + embeddings.json)
// 打包成單一 .zip,換電腦時匯入還原,連白板位置 / 連結 / section / embedding 一起回來。
// 舊版備份的 embeddings 內嵌在 index.json(schema v1)也吃得下:還原 reload 後
// fsAdapter 的升級檢查會自動把它搬到 embeddings.json。
// 桌面版功能 — 直接讀寫 $APPDATA(或自訂)cardbox/ 底下的真實檔案,格式跟 fsAdapter 一致,
// 還原後 reload 就能無痛接上。

const NOT_DESKTOP = '備份 / 還原僅在桌面版可用'

// 匯出整包備份 .zip
export async function exportBackup(): Promise<{ ok: boolean; reason?: string }> {
  if (!isTauri()) return { ok: false, reason: NOT_DESKTOP }

  // M11:直接讀磁碟前先把 autosave 的 1s debounce 內變更落盤,備份才含最新狀態;
  // flushIndexNow 補 flushNow 蓋不到的縫(store 無 dirty 時背景 embedding 排的 index 寫入)
  await flushNow()
  await flushIndexNow()
  await flushEmbeddingsNow()

  const { exists, readDir, readTextFile } = await import('@tauri-apps/plugin-fs')
  const { default: JSZip } = await import('jszip')

  const zip = new JSZip()

  const cardsDir = await cardboxPath(`${ROOT}/cards`)
  if (await exists(cardsDir)) {
    const entries = await readDir(cardsDir).catch(() => [])
    const folder = zip.folder('cards')!
    for (const e of entries) {
      if (!e.isFile || !e.name?.endsWith('.md')) continue
      const text = await readTextFile(await cardboxPath(`${ROOT}/cards/${e.name}`))
      folder.file(e.name, text)
    }
  }

  const indexPath = await cardboxPath(`${ROOT}/index.json`)
  if (await exists(indexPath)) {
    zip.file('index.json', await readTextFile(indexPath))
  }

  // embedding 是可重生快取,但備份帶著它,還原後就不用整批重算(5000 卡要跑很久)
  const embPath = await cardboxPath(`${ROOT}/embeddings.json`)
  if (await exists(embPath)) {
    zip.file('embeddings.json', await readTextFile(embPath))
  }

  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const defaultName = `topoi-backup-${new Date().toISOString().slice(0, 10)}.zip`
  // 對話框 + 寫檔在 Rust 端完成,路徑不經 webview(audit H11/M13,取代 write_external_file)
  return saveSingleFile(
    bytes,
    defaultName,
    [{ name: '備份檔', extensions: ['zip'] }],
    'application/zip',
  )
}

// 匯入備份 .zip → 覆蓋目前資料 → 寫完直接 reload(不回頭)。
// H6 的還原順序是刻意的:解壓全數成功 → pre-restore 備份成功 → 才動現有資料。
// 任何一步失敗都在 clearAll 之前返回,原資料一根汗毛都不少。
export async function importBackup(): Promise<{
  ok: boolean
  reason?: string
  needReload?: boolean
}> {
  if (!isTauri()) return { ok: false, reason: NOT_DESKTOP }

  const { invoke } = await import('@tauri-apps/api/core')
  const { default: JSZip } = await import('jszip')

  // 對話框 + 讀檔在 Rust 端完成,webview 只拿到 bytes(audit H11;base64 通道 audit M13)
  const pickedB64 = await invoke<string | null>('open_file_dialog_read', {
    title: '選擇備份 .zip',
    filters: [{ name: '備份檔', extensions: ['zip'] }],
  })
  if (pickedB64 === null) return { ok: false, reason: '已取消' }
  const bytes = b64ToBytes(pickedB64)
  const zip = await JSZip.loadAsync(bytes)

  // 驗一下這真的是藕記(Topoi)備份(至少要有 cards/ 或 index.json)
  const cardFiles = Object.keys(zip.files).filter(
    (n) => n.startsWith('cards/') && n.endsWith('.md'),
  )
  const hasIndex = zip.file('index.json') !== null
  if (cardFiles.length === 0 && !hasIndex) {
    return { ok: false, reason: '這個檔案不是藕記的備份檔,資料沒有變動。請選「匯出備份 .zip」做出來的那個 .zip' }
  }

  // 先把 zip 內容「全部」解進記憶體,確認每個 entry 都完好才准動現有資料
  const cards: { name: string; text: string }[] = []
  let indexText: string | null = null
  let embText: string | null
  try {
    for (const name of cardFiles) {
      cards.push({
        name: name.slice('cards/'.length),
        text: await zip.file(name)!.async('string'),
      })
    }
    if (hasIndex) indexText = await zip.file('index.json')!.async('string')
    // 新版備份才有 embeddings.json;舊版沒有也沒關係(內嵌在 index.json 或直接重算)
    embText = (await zip.file('embeddings.json')?.async('string')) ?? null
  } catch (err) {
    return {
      ok: false,
      reason: `備份檔解壓失敗,已中止(原資料未動):${err instanceof Error ? err.message : String(err)}`,
    }
  }

  // 停掉所有背景寫入者再動磁碟:clearAll 之後記憶體 indexCache 是空的,
  // 放任 autosave / 背景 embedding 排 index 寫入,會用空資料覆寫剛還原好的 index.json。
  // flushNow 先走(讓 pre-restore 備份收到最新狀態),flushIndexNow 等掉 in-flight 的寫入
  await flushNow()
  stopAutosave()
  stopBackgroundEmbedding()
  await flushIndexNow()
  await flushEmbeddingsNow()

  // 「先刪後寫」唯一的復原點:pre-restore 整包備份。備不成就不清
  const backupDir = await backupDataNow('pre-restore')
  if (backupDir === null) {
    startAutosave() // 中止還原,恢復正常寫入
    return { ok: false, reason: '還原前自動備份失敗,已中止還原(原資料未動)' }
  }

  try {
    await clearAll()
    for (const c of cards) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/cards/${c.name}`), c.text)
    }
    if (indexText !== null) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/index.json`), indexText)
    }
    if (embText !== null) {
      await writeTextFileAtomic(await cardboxPath(`${ROOT}/embeddings.json`), embText)
    }
  } catch (err) {
    // 過了 clearAll 就沒有回頭路:磁碟已動,不能讓使用者停在「記憶體舊世界 +
    // autosave 已停」的狀態繼續編輯。直接 reload 以磁碟現況重啟(內容已預先解壓
    // 驗證過,會走到這裡只剩磁碟層錯誤);完整舊資料在 cardbox/backups/pre-restore-*
    console.error('[backup] 還原寫檔中途失敗,以磁碟現況重啟', err)
    window.location.reload()
    return { ok: false, reason: '還原寫入中途失敗,舊資料已備份在 cardbox/backups/' }
  }

  // 直接 reload,不留「記憶體與磁碟脫鉤」的空窗(還原後 store / indexCache 都是舊世界的)
  window.location.reload()
  return { ok: true, needReload: true }
}
