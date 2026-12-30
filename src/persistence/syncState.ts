import { exists, mkdir, readTextFile } from '@tauri-apps/plugin-fs'
import { writeTextFileAtomic } from './atomicWrite'
import { defaultDataBase, joinPath } from './dataDirBases'

// 「這台電腦」同步到哪裡的紀錄。固定放 $HOME/Topoi/cardbox/(跟資料夾指標檔同一處),
// 不跟著使用者自訂的資料夾走:那個資料夾可能搬去別台,而每台的進度本來就不一樣。
// 不放 localStorage:清掉 WebView2 資料會讓同步無聲關掉。

export type SyncState = {
  // 同步資料夾的完整路徑(…/藕記同步/cardbox);null = 沒開
  folder: string | null
  // 這份進度是對哪個資料夾說的。使用者換了資料夾,進度就不能沿用
  dataDir: string | null
  baseId: string | null
  baseFp: string | null
  ancestors: string[]
  baseCards: number
  basePlacements: number
  // 剛載入別台的版本、還沒重開:重開後第一次算出來的指紋就是基準
  // (檔案轉一圈回來可能有正規化差異,用重開後的實際內容最準)
  basePending: boolean
  // 上次開起來發現資料忽然不見了,使用者還沒決定怎麼辦
  lost: boolean
  lastPushAt: number | null
  lastLoadAt: number | null
}

export const EMPTY_STATE: SyncState = {
  folder: null,
  dataDir: null,
  baseId: null,
  baseFp: null,
  ancestors: [],
  baseCards: 0,
  basePlacements: 0,
  basePending: false,
  lost: false,
  lastPushAt: null,
  lastLoadAt: null,
}

async function stateFile(): Promise<{ dir: string; file: string }> {
  const dir = joinPath(await defaultDataBase(), 'cardbox')
  return { dir, file: joinPath(dir, 'sync-state.json') }
}

export async function loadSyncState(): Promise<SyncState> {
  const { file } = await stateFile()
  if (!(await exists(file))) return { ...EMPTY_STATE }
  const text = await readTextFile(file)
  try {
    return { ...EMPTY_STATE, ...(JSON.parse(text) as Partial<SyncState>) }
  } catch (err) {
    // 壞了就當沒同步過:最多多問使用者一次,不會蓋掉東西
    console.error('[sync] sync-state.json 解析失敗,當成沒開過同步', err)
    return { ...EMPTY_STATE }
  }
}

export async function saveSyncState(changes: Partial<SyncState>): Promise<SyncState> {
  const { dir, file } = await stateFile()
  await mkdir(dir, { recursive: true })
  const next = { ...(await loadSyncState()), ...changes }
  await writeTextFileAtomic(file, JSON.stringify(next, null, 2))
  return next
}
