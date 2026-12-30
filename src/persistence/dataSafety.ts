import { copyFile, exists, mkdir, readDir, remove, rename } from '@tauri-apps/plugin-fs'
import { getVersion } from '@tauri-apps/api/app'
import { appToast } from '../app/dialogStore'

// 資料安全網(2026-06-28):更新 app 時保護既有卡片不毀損。
// 詳見 DECISIONS.md「資料安全網:更新不毀既有卡片」。
//
// 三道防線:
//  A. index.json 帶 schemaVersion / appVersion,未來改格式時有判斷依據(欄位定義在 fsAdapter)
//  B. index.json 解析失敗時改名備份壞檔、不讓 autosave 用空資料覆蓋(backupCorruptIndex)
//  C. 偵測到 app 版本變動 / schema 升級時,先整包備份 cards/ + index.json(backupData)
//
// 注意:卡片本體是 cards/<id>.md 一張一檔,本來就跟 app 解耦、更新時不會被碰;
// 真正脆弱的是 index.json(位置 / 連結 / section / embedding)。這三道防線主要在守它。

// 目前資料格式版本。日後若改 index.json / 卡片檔結構,把這個 +1,
// 並在 fsAdapter 的升級檢查裡依舊版號逐步轉換(migration)。
// v2(2026-07-11,audit H10):embeddings 從 index.json 搬到獨立的 embeddings.json,
// 讓 placements/links 的高頻 autosave 不再背著 ~10MB embedding 一起重寫。
export const CURRENT_SCHEMA_VERSION = 2

// 自動備份最多保留幾份(以名稱尾巴的時間戳淘汰最舊的)。
const MAX_BACKUPS = 5

type Abs = (rel: string) => Promise<string>

// 備份資料夾用的時間戳:YYYYMMDD-HHMMSS。app runtime 用 Date 沒問題。
export function backupStamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  )
}

export function createDataSafety(abs: Abs) {
  // 當前 app 版本(讀 tauri.conf.json 的 version)。非 Tauri / 取不到回 null。
  async function currentAppVersion(): Promise<string | null> {
    try {
      return await getVersion()
    } catch {
      return null
    }
  }

  // 防線 B:index.json 解析失敗時,把壞檔改名保存(不刪、不覆蓋),讓人事後能撿回。
  // 改名後 fsAdapter 會以空 index 繼續(卡片內文仍安全),下次 autosave 寫的是新檔,
  // 不會把壞檔原地蓋掉。
  async function backupCorruptIndex(): Promise<void> {
    const stamp = backupStamp()
    const src = await abs('cardbox/index.json')
    const dest = await abs(`cardbox/index.json.corrupt-${stamp}`)
    // 訊息不提 index.json(第三次審查第 3 條:使用者不知道那是什麼、要備哪個資料夾),
    // 直接給「打開資料夾」;壞檔的檔名在資料夾裡看得到
    const openFolder = {
      label: '打開資料夾',
      onClick: () => {
        void abs('cardbox')
          .then(async (dir) => (await import('@tauri-apps/plugin-shell')).open(dir))
          .catch((e) => console.error('[dataSafety] 打開資料夾失敗', e))
      },
    }
    try {
      await rename(src, dest)
      appToast(
        '白板位置和連線的紀錄讀不出來,壞掉的那份已經另存起來,沒有刪掉。' +
          '卡片內容都還在;要找回位置和連線,到設定 → 資料與備份,用備份還原。',
        'error',
        { action: openFolder, durationMs: 20000 },
      )
    } catch (err) {
      console.error('[dataSafety] 備份壞掉的 index.json 失敗', err)
      appToast(
        '白板位置和連線的紀錄讀不出來,也沒辦法另存一份。卡片內容都還在。' +
          '先別新增或移動卡片:按「打開資料夾」把整個資料夾複製到別處保存,再關掉藕記。',
        'error',
        { action: openFolder, durationMs: 30000 },
      )
    }
  }

  // 防線 C:整包備份 cards/*.md + index.json 到 cardbox/backups/<label>-<時間戳>/。
  // 只備份卡片與 index.json:embeddings.json 可重算,舊版留下的 snapshots/ 縮圖快取開機時就清掉了。
  // 回傳備份資料夾名稱;失敗回 null(失敗不該擋住正常啟動)。
  async function backupData(label: string): Promise<string | null> {
    const dirName = `${label}-${backupStamp()}`
    const rel = `cardbox/backups/${dirName}`
    try {
      await mkdir(await abs(`${rel}/cards`), { recursive: true })

      const idxSrc = await abs('cardbox/index.json')
      if (await exists(idxSrc)) {
        await copyFile(idxSrc, await abs(`${rel}/index.json`))
      }

      const entries = await readDir(await abs('cardbox/cards')).catch(() => [])
      for (const e of entries) {
        if (e.isFile && e.name?.endsWith('.md')) {
          await copyFile(
            await abs(`cardbox/cards/${e.name}`),
            await abs(`${rel}/cards/${e.name}`),
          )
        }
      }

      await pruneBackups()
      return dirName
    } catch (err) {
      console.error('[dataSafety] 自動備份失敗', err)
      return null
    }
  }

  // 只留最近 MAX_BACKUPS 份。排序只看尾巴的時間戳:名稱開頭是 label(v0.5.0 / pre-restore),
  // 直接照名稱排的話 pre-restore 永遠排在 v* 前面,已經有 5 份升級備份時,剛做好的還原備份會馬上被刪掉。
  // 載入同步版本前的備份(pre-sync)另外只留 1 份:兩台輪流用每天都會做,混在一起會把升級備份擠光
  async function pruneBackups(): Promise<void> {
    const root = await abs('cardbox/backups')
    const names = (await readDir(root).catch(() => []))
      .filter((e) => e.isDirectory)
      .map((e) => e.name)
      .sort((a, b) => (a.slice(-15) < b.slice(-15) ? -1 : 1))
    const isSync = (n: string) => n.startsWith('pre-sync-')
    const old = [
      ...names.filter((n) => !isSync(n)).slice(0, -MAX_BACKUPS),
      ...names.filter(isSync).slice(0, -1),
    ]
    for (const n of old) {
      try {
        await remove(await abs(`cardbox/backups/${n}`), { recursive: true })
      } catch (err) {
        console.warn('[dataSafety] 刪舊備份失敗', n, err)
      }
    }
  }

  return { currentAppVersion, backupCorruptIndex, backupData }
}
