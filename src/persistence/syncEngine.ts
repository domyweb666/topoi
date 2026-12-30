import { exists, mkdir, readTextFile, writeFile } from '@tauri-apps/plugin-fs'
import { cardboxPath, ROOT } from './fsAdapter'
import { getEffectiveDataDir } from './dataLocation'
import { backupStamp } from './dataSafety'
import { replaceAllData } from './replaceData'
import { isTauri } from './tauriEnv'
import { decide, heads, type Snapshot, type Verdict } from './syncDecide'
import { currentLibrary, fingerprint, isEmptyLibrary, type Library } from './syncFingerprint'
import { loadSyncState, saveSyncState, type SyncState } from './syncState'
import {
  buildLibraryZip,
  readSnapshotFiles,
  readSnapshots,
  SyncError,
  tidySnapshots,
  markSuperseded,
  writeSnapshot,
  zipReady,
} from './syncSnapshots'
import { useSyncStore, type SyncPhase } from './syncStore'
import { cloudInfo } from './cloudFolders'
import { flushActiveEditor, useEditingStore } from '../store/editingStore'

// 同步資料夾(2026-12-30,做法從 AI NOTE 搬過來):幾台電腦輪流用同一份卡片。
// 正在用的資料永遠留在本機,雲端資料夾只放完整快照。直接在雲端資料夾裡編輯的話,
// index.json 是整檔覆寫,兩台同時開著,後存的會把先存的位置和連線蓋掉。

const POLL_MS = 60 * 1000
// 開著的時候最多多久寫一份:每份都是整庫,不必每次改動都傳。關窗時一定會寫
const PUSH_INTERVAL_MS = 5 * 60 * 1000
// 雲端磁碟沒回應時別卡住
const FOLDER_TIMEOUT_MS = 40 * 1000
const CLOSE_TIMEOUT_MS = 20 * 1000

let started = false
// 這次開起來有卡片讀不到:記憶體裡的不完整,整個工作階段都不准寫出去
let blockedReason: string | null = null
let queue: Promise<unknown> = Promise.resolve()

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn)
  queue = run.catch(() => undefined)
  return run
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SyncError(message)), ms)
  })
  return Promise.race([p, limit]).finally(() => clearTimeout(timer))
}

function show(phase: SyncPhase, remote: Snapshot | null = null, error: string | null = null): void {
  useSyncStore.setState({
    phase,
    error,
    remote: remote && {
      id: remote.id,
      deviceName: remote.deviceName,
      createdAt: remote.createdAt,
      cards: remote.cards,
    },
  })
}

function showState(st: SyncState): void {
  useSyncStore.setState({
    folder: st.folder,
    firstTime: st.baseId === null,
    lastPushAt: st.lastPushAt,
    lastLoadAt: st.lastLoadAt,
  })
}

function fail(prefix: string, err: unknown): void {
  console.warn('[sync]', prefix, err)
  const detail = err instanceof Error ? err.message : String(err)
  show('error', null, err instanceof SyncError ? detail : `${prefix}:${detail}`)
}

function looksLost(lib: Library, st: SyncState): boolean {
  if (st.baseId === null) return false
  return (
    (st.baseCards > 0 && lib.cards.size === 0) || (st.basePlacements > 0 && lib.placements.size === 0)
  )
}

async function adopt(snap: Snapshot, changes: Partial<SyncState> = {}): Promise<void> {
  showState(
    await saveSyncState({
      dataDir: await getEffectiveDataDir(),
      baseId: snap.id,
      baseFp: snap.fp,
      ancestors: snap.ancestors,
      baseCards: snap.cards,
      basePlacements: snap.placements,
      basePending: false,
      lost: false,
      ...changes,
    }),
  )
}

type Look = { st: SyncState; lib: Library; snaps: Snapshot[]; verdict: Verdict }

// 看一眼資料夾,更新畫面狀態。回 null = 沒開、或這次看不成
async function look(): Promise<Look | null> {
  let st: SyncState
  try {
    st = await loadSyncState()
  } catch (err) {
    fail('讀不到同步紀錄', err)
    return null
  }
  if (!st.folder) {
    show('off')
    return null
  }
  if (blockedReason) {
    show('error', null, blockedReason)
    return null
  }
  const folder = st.folder
  try {
    const dataDir = await getEffectiveDataDir()
    if (st.baseId !== null && st.dataDir !== dataDir) {
      // 換過資料夾:之前的進度是對另一份資料說的
      st = await saveSyncState({ dataDir, baseId: null, baseFp: null, ancestors: [], lost: false })
    }
    const lib = currentLibrary()
    if (!st.lost && looksLost(lib, st)) st = await saveSyncState({ lost: true })
    const local = { fp: await fingerprint(lib), empty: isEmptyLibrary(lib), lost: st.lost }
    const read = async () => {
      const snaps = await readSnapshots(folder)
      const verdict = decide(snaps, st, local)
      const ready = 'remote' in verdict ? await zipReady(folder, verdict.remote) : true
      return { snaps, verdict, ready }
    }
    const { snaps, verdict, ready } = await withTimeout(
      read(),
      FOLDER_TIMEOUT_MS,
      '同步資料夾沒有回應。確認雲端程式有開著。',
    )
    showState(st)
    if (verdict.state === 'same') {
      await adopt(verdict.remote)
      show('synced')
      return { st, lib, snaps, verdict: { state: 'synced' } }
    }
    if ('remote' in verdict) show(ready ? verdict.state : 'downloading', verdict.remote)
    else show(verdict.state)
    return { st, lib, snaps, verdict }
  } catch (err) {
    fail('讀不到同步資料夾', err)
    return null
  }
}

async function push(seen: Look, replaces: Snapshot[]): Promise<boolean> {
  const folder = seen.st.folder
  if (!folder) return false
  const before = useSyncStore.getState().busy
  if (before === null) useSyncStore.setState({ busy: 'pushing' })
  try {
    const { deviceName } = await cloudInfo()
    const snap = await writeSnapshot({
      folder,
      lib: seen.lib,
      base: seen.st,
      deviceName,
      replaces,
      expectedHeads: heads(seen.snaps).map((s) => s.id),
    })
    await adopt(snap, { lastPushAt: snap.createdAt })
    show('synced')
    await tidySnapshots(folder, replaces)
    return true
  } catch (err) {
    fail('寫不進同步資料夾', err)
    return false
  } finally {
    if (before === null) useSyncStore.setState({ busy: null })
  }
}

async function check(force: boolean): Promise<void> {
  const seen = await look()
  if (seen?.verdict.state !== 'local_changed') return
  if (force || Date.now() - (seen.st.lastPushAt ?? 0) >= PUSH_INTERVAL_MS) await push(seen, [])
}

export function syncNow(): Promise<void> {
  flushActiveEditor()
  return exclusive(() => check(true))
}

// 關窗前寫最後一份。寫不完也不會壞:正在用的資料在本機,下次打開會再寫
export async function syncBeforeClose(): Promise<void> {
  if (!started || useSyncStore.getState().folder === null) return
  useSyncStore.setState({ busy: 'closing' })
  try {
    await withTimeout(exclusive(() => check(true)), CLOSE_TIMEOUT_MS, '關閉前沒來得及寫完')
  } catch (err) {
    console.warn('[sync] 關窗前同步沒完成,下次打開再寫', err)
  }
}

// 使用者對「另一台有新版 / 兩台都改過」的決定
export function resolveSync(action: 'load' | 'keep_local', remoteId: string): Promise<void> {
  // 先收掉編輯器:選了對方的版本之後,不能讓它再把舊內容寫回來
  flushActiveEditor()
  useEditingStore.getState().setEditing(null)
  const shown = useSyncStore.getState().phase
  return exclusive(async () => {
    const seen = await look()
    if (!seen) return
    const { verdict, snaps, st } = seen
    // 使用者答的是畫面上那個問題。答案送到時情況變了(例如剛好又改了一張卡),就讓他看新的再選
    if (!('remote' in verdict) || verdict.remote.id !== remoteId || useSyncStore.getState().phase !== shown) {
      return
    }
    const others = heads(snaps).filter((s) => s.id !== remoteId)
    if (action === 'keep_local') {
      await push(seen, [...others, verdict.remote])
      return
    }
    await load(st, verdict.remote, others, verdict.state === 'conflict' ? seen.lib : null)
  })
}

async function load(st: SyncState, remote: Snapshot, others: Snapshot[], unsynced: Library | null) {
  const folder = st.folder
  if (!folder) return
  useSyncStore.setState({ busy: 'loading' })
  try {
    const files = await readSnapshotFiles(folder, remote)
    if (unsynced) await keepLocalCopy(unsynced)
    // 向量不在快照裡,這台原本算好的留著用;對不上內文的會在背景重算
    const embPath = await cardboxPath(`${ROOT}/embeddings.json`)
    const embText = (await exists(embPath)) ? await readTextFile(embPath) : null
    const result = await replaceAllData({ ...files, embText }, 'pre-sync')
    if (result === 'backup_failed') throw new SyncError('載入前的備份沒有做成,所以沒有載入。這台的卡片沒有變動。')
    if (result === 'done') {
      try {
        await adopt(remote, { basePending: true, lastLoadAt: Date.now() })
        await markSuperseded(folder, others, remote.id)
      } catch (err) {
        // 資料已經換好,只是紀錄沒寫到:重開後內容一樣會自己接上,最多再問一次
        console.warn('[sync] 載入後的紀錄沒寫完', err)
      }
    }
    // 寫到一半失敗也要重開:磁碟已經動過,基準沒推進,重開後會再問一次要用哪份
    window.location.reload()
  } catch (err) {
    fail('沒有載入成功', err)
    useSyncStore.setState({ busy: null })
  }
}

// 這台有還沒同步出去的內容:另存一份能用「匯入備份」救回來的 zip,不會被自動清掉
async function keepLocalCopy(lib: Library): Promise<void> {
  await mkdir(await cardboxPath(`${ROOT}/backups`), { recursive: true })
  await writeFile(
    await cardboxPath(`${ROOT}/backups/sync-conflict-${backupStamp()}.zip`),
    await buildLibraryZip(lib),
  )
}

// 資料載完、autosave 開始之前呼叫一次。不擋啟動:雲端磁碟可能很慢
export function startSync(readFailures: number): void {
  if (!isTauri() || started) return
  started = true
  if (readFailures > 0) blockedReason = '這次有卡片讀不到,先不同步。確認檔案都在之後,重開藕記。'
  const atLoad = currentLibrary()
  void exclusive(async () => {
    try {
      const st = await loadSyncState()
      showState(st)
      if (!st.folder) return
      show('checking')
      if (st.basePending) {
        // 有卡片讀不到的話,現在的內容不能當基準;清掉指紋,之後會被當成改過而不是沒改過
        const baseFp = blockedReason ? null : await fingerprint(atLoad)
        await saveSyncState({ basePending: false, baseFp })
      }
    } catch (err) {
      fail('讀不到同步紀錄', err)
      return
    }
    await check(false)
  })
  const tick = () => {
    const { folder, busy } = useSyncStore.getState()
    if (folder !== null && busy === null) void exclusive(() => check(false))
  }
  setInterval(tick, POLL_MS)
  // 從另一台走回來,切回藕記就先看一眼,不用等一分鐘
  window.addEventListener('focus', tick)
}
