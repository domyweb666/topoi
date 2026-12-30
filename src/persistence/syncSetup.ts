import { copyFile, exists, mkdir, readDir, remove, writeTextFile } from '@tauri-apps/plugin-fs'
import { ROOT, flushEmbeddingsNow, flushIndexNow } from './fsAdapter'
import { flushNow, startAutosave, stopAutosave } from './autosave'
import { copyCardboxData, getDataDirOverride, setDataBase } from './dataLocation'
import { defaultDataBase, joinPath, trimEnd } from './dataDirBases'
import { backupStamp } from './dataSafety'
import { cloudInfo } from './cloudFolders'
import { saveSyncState } from './syncState'
import { useSyncStore } from './syncStore'
import { syncNow } from './syncEngine'
import { SyncError } from './syncSnapshots'
import { flushActiveEditor } from '../store/editingStore'

// 開啟 / 停止同步資料夾。

const FOLDER_NAME = '藕記同步'

// 使用者選的資料夾 → 真正放快照的位置。結尾一定是 cardbox:
// 檔案權限只放行 **/cardbox/**(audit H11 收窄的),沿用這個名字就不用再開洞
export function snapshotFolder(picked: string): string {
  const base = trimEnd(picked)
  const parts = base.split(/[\\/]/)
  if (parts.at(-1) === ROOT && parts.at(-2) === FOLDER_NAME) return base
  return joinPath(base, parts.at(-1) === FOLDER_NAME ? ROOT : `${FOLDER_NAME}/${ROOT}`)
}

export function isInside(path: string, parent: string): boolean {
  const norm = (p: string) => {
    const s = trimEnd(p).replaceAll('\\', '/')
    return path.startsWith('/') ? s : s.toLowerCase()
  }
  return `${norm(path)}/`.startsWith(`${norm(parent)}/`)
}

// 正在用的資料是不是就放在雲端資料夾裡(以前「把資料夾指到雲端」的用法)
export async function dataInCloud(picked?: string): Promise<boolean> {
  const current = getDataDirOverride()
  if (current === null) return false
  const parents = (await cloudInfo()).folders.map((f) => f.path)
  if (picked) parents.push(picked)
  return parents.some((p) => isInside(current, p))
}

async function copyVersions(from: string, to: string): Promise<void> {
  const src = joinPath(from, `${ROOT}/.versions`)
  const dst = joinPath(to, `${ROOT}/.versions`)
  if (!(await exists(src))) return
  for (const dir of await readDir(src)) {
    if (!dir.isDirectory) continue
    await mkdir(joinPath(dst, dir.name), { recursive: true })
    const files = await readDir(joinPath(src, dir.name))
    await Promise.all(
      files
        .filter((f) => f.isFile)
        .map((f) => copyFile(joinPath(src, `${dir.name}/${f.name}`), joinPath(dst, `${dir.name}/${f.name}`))),
    )
  }
}

// 把正在用的資料從雲端資料夾搬回這台電腦。雲端那份不刪,留著當備份
async function moveDataHome(): Promise<void> {
  const from = getDataDirOverride()
  if (from === null) return
  const home = await defaultDataBase()
  // 家裡已經有另一份(改用雲端之前留下的):不蓋它,放到旁邊的新資料夾
  const taken = await exists(joinPath(home, `${ROOT}/index.json`))
  const to = taken ? `${home}-${backupStamp()}` : home
  // 版本紀錄先搬、index.json 最後:中途失敗時新位置沒有 index.json,不會被當成一份完整的資料
  await copyVersions(from, to)
  await copyCardboxData(from, to)
  await setDataBase(to)
}

// 回傳 true = 資料搬過家,呼叫端要 reload
export async function enableSync(picked: string): Promise<boolean> {
  const folder = snapshotFolder(picked)
  try {
    await mkdir(folder, { recursive: true })
    const probe = joinPath(folder, `.write-test-${crypto.randomUUID()}`)
    await writeTextFile(probe, 'ok')
    await remove(probe)
  } catch (err) {
    throw new SyncError(`這個資料夾寫不進去:${err instanceof Error ? err.message : String(err)}`)
  }

  if (await dataInCloud(picked)) {
    flushActiveEditor()
    await flushNow()
    stopAutosave()
    try {
      await flushIndexNow()
      await flushEmbeddingsNow()
      // 先記下同步設定再搬:搬完位置就換了,那之後不能再有會失敗的步驟
      await saveSyncState({ folder })
      await moveDataHome()
      return true
    } catch (err) {
      await saveSyncState({ folder: null }).catch(() => undefined)
      startAutosave()
      throw err
    }
  }
  await saveSyncState({ folder })
  useSyncStore.setState({ folder, dismissedId: null, phase: 'checking' })
  void syncNow()
  return false
}

// 只停止同步。資料夾裡的快照不刪,別台電腦可能還在用。
// 進度也留著:之後在同一個資料夾重新打開,才知道兩邊是怎麼接上的
export async function disableSync(): Promise<void> {
  await saveSyncState({ folder: null })
  useSyncStore.setState({ folder: null, phase: 'off', remote: null, error: null })
}
