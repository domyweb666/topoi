import { exists, readDir, readFile, readTextFile, remove, rename, stat, writeFile } from '@tauri-apps/plugin-fs'
import { writeTextFileAtomic } from './atomicWrite'
import { buildCardFile } from './cardFileCodec'
import { CURRENT_SCHEMA_VERSION } from './dataSafety'
import { joinPath } from './dataDirBases'
import { heads, type Snapshot } from './syncDecide'
import { fingerprint, sha256Hex, type Library } from './syncFingerprint'

// 同步資料夾裡的檔案:
//   <id>.zip    cards/*.md + index.json,跟「匯出備份 .zip」同格式,也能手動匯入
//   <id>.json   這份快照的說明;zip 寫完才寫,大小對得上才算雲端傳完
// embeddings 不放:可以重算,一份 10MB 而且每次都不同,放了每次同步都要傳一大包。

const FORMAT = 1
const KEEP_SNAPSHOTS = 5
const STALE_TMP_MS = 24 * 60 * 60 * 1000
const SNAPSHOT_ID = /^[0-9a-f]{32}$/

// 訊息直接給使用者看
export class SyncError extends Error {}

export type LibraryFiles = { cards: { name: string; text: string }[]; indexText: string }

export async function buildLibraryZip(lib: Library): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const c of lib.cards.values()) zip.file(`cards/${c.id}.md`, buildCardFile(c))
  zip.file(
    'index.json',
    JSON.stringify({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      placements: [...lib.placements.values()],
      links: [...lib.links.values()],
      sections: [...lib.sections.values()],
    }),
  )
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 3 } })
}

function parseManifest(stem: string, text: string): Snapshot | null {
  let m: Partial<Snapshot>
  try {
    m = JSON.parse(text) as Partial<Snapshot>
  } catch {
    // 名字像我們寫的才等它傳完;使用者自己放的 json 不管
    if (SNAPSHOT_ID.test(stem)) throw new SyncError('同步資料夾裡有檔案還沒傳完,等一下會自動再試。')
    return null
  }
  // 檔名跟 id 對不上的是雲端程式產生的衝突副本,內容重複,略過
  if (!m || m.app !== 'ouji-sync' || m.id !== stem) return null
  if ((m.format ?? 0) > FORMAT || (m.schemaVersion ?? 0) > CURRENT_SCHEMA_VERSION) {
    throw new SyncError('另一台電腦的藕記比較新。先把這台更新到同一版,再繼續同步。')
  }
  return { ...m, ancestors: m.ancestors ?? [] } as Snapshot
}

// 所有看得懂的快照說明,舊到新。任何一份讀不到就整個丟錯:漏看一份會誤判成沒有新版而蓋過去
export async function readSnapshots(folder: string): Promise<Snapshot[]> {
  // 不自己建:雲端磁碟沒掛上時建出來的是假的空資料夾
  if (!(await exists(folder))) {
    throw new SyncError('找不到同步資料夾。確認雲端程式有開著,或重新選一次資料夾。')
  }
  const out: Snapshot[] = []
  for (const e of await readDir(folder)) {
    // 舊版 macOS 的 iCloud 把還沒下載的檔換成「.檔名.icloud」
    if (/^\.[0-9a-f]{32}\.json\.icloud$/.test(e.name)) {
      throw new SyncError('同步資料夾裡有檔案還沒下載,等一下會自動再試。')
    }
    if (!e.isFile || !e.name.endsWith('.json')) continue
    let text: string
    try {
      text = await readTextFile(joinPath(folder, e.name))
    } catch (err) {
      console.warn('[sync] 讀不到快照說明', e.name, err)
      throw new SyncError('同步資料夾裡有檔案還讀不到,等雲端程式傳完會自動再試。')
    }
    const snap = parseManifest(e.name.slice(0, -'.json'.length), text)
    if (snap) out.push(snap)
  }
  return out.sort((a, b) => a.createdAt - b.createdAt)
}

export async function zipReady(folder: string, snap: Snapshot): Promise<boolean> {
  try {
    return (await stat(joinPath(folder, `${snap.id}.zip`))).size === snap.size
  } catch {
    return false
  }
}

async function mark(folder: string, snap: Snapshot, fields: Partial<Snapshot>): Promise<void> {
  await writeTextFileAtomic(joinPath(folder, `${snap.id}.json`), JSON.stringify({ ...snap, ...fields }))
}

export async function markSuperseded(folder: string, snaps: Snapshot[], by: string): Promise<void> {
  for (const s of snaps) await mark(folder, s, { kept: true, supersededBy: by })
}

export type WriteInput = {
  folder: string
  lib: Library
  base: { baseId: string | null; ancestors: string[] }
  deviceName: string
  // 這份要取代的對方版本(使用者選了「用這台的」)
  replaces: Snapshot[]
  // 比對時看到的最新版本。寫之前再看一次,變了就不寫
  expectedHeads: string[]
}

export async function writeSnapshot(input: WriteInput): Promise<Snapshot> {
  const { folder, lib, base, replaces } = input
  const bytes = await buildLibraryZip(lib)
  const id = crypto.randomUUID().replaceAll('-', '')
  const zipPath = joinPath(folder, `${id}.zip`)
  await writeFile(`${zipPath}.tmp`, bytes)

  // 確認放在最後一步、大檔寫完之後:中間隔越短,跟另一台撞在一起的機會越小
  const snaps = await readSnapshots(folder)
  const now = heads(snaps).map((s) => s.id).sort().join()
  if (now !== [...input.expectedHeads].sort().join()) {
    await remove(`${zipPath}.tmp`).catch(() => undefined)
    throw new SyncError('另一台電腦剛放了新的版本進來,這次先不寫,等一下會重新比對。')
  }
  await rename(`${zipPath}.tmp`, zipPath)

  const ancestors = [...base.ancestors]
  if (base.baseId) ancestors.push(base.baseId)
  for (const r of replaces) ancestors.push(...r.ancestors, r.id)
  // 被這份的來源取代過的版本也算祖先,第三台電腦才接得上
  const known = new Set(ancestors)
  for (const s of snaps) if (s.supersededBy && known.has(s.supersededBy)) ancestors.push(s.id)

  const snap: Snapshot = {
    app: 'ouji-sync',
    format: FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id,
    ancestors: [...new Set(ancestors)].slice(-500),
    deviceName: input.deviceName,
    createdAt: Date.now(),
    size: bytes.length,
    sha256: await sha256Hex(bytes),
    fp: await fingerprint(lib),
    cards: lib.cards.size,
    placements: lib.placements.size,
  }
  await writeTextFileAtomic(joinPath(folder, `${id}.json`), JSON.stringify(snap))
  return snap
}

// 收尾:標記被取代的、清掉太舊的。失敗不影響剛寫好的那份,下次再清
export async function tidySnapshots(folder: string, replaced: Snapshot[]): Promise<void> {
  try {
    for (const s of replaced) await mark(folder, s, { kept: true })
    const snaps = await readSnapshots(folder)
    const protect = new Set(heads(snaps).map((s) => s.id))
    for (const s of snaps.filter((x) => !x.kept).slice(0, -KEEP_SNAPSHOTS)) {
      if (protect.has(s.id)) continue
      // 先刪說明再刪 zip:中途失敗只會留下沒人認得的 zip,不會留下找不到 zip 的說明
      await remove(joinPath(folder, `${s.id}.json`))
      await remove(joinPath(folder, `${s.id}.zip`))
    }
    for (const e of await readDir(folder)) {
      if (!e.name.endsWith('.tmp')) continue
      const path = joinPath(folder, e.name)
      const at = (await stat(path)).mtime?.getTime()
      if (at !== undefined && Date.now() - at > STALE_TMP_MS) await remove(path)
    }
  } catch (err) {
    console.warn('[sync] 清舊快照失敗,下次再清', err)
  }
}

// 讀進記憶體並驗完整,還沒動到這台的任何檔案
export async function readSnapshotFiles(folder: string, snap: Snapshot): Promise<LibraryFiles> {
  const bytes = await readFile(joinPath(folder, `${snap.id}.zip`))
  if ((await sha256Hex(bytes)) !== snap.sha256) {
    throw new SyncError('這份檔案還沒傳完整,等雲端程式同步好再試一次。')
  }
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(bytes)
  const index = zip.file('index.json')
  if (!index) throw new SyncError('這份檔案的內容不完整,沒有載入。')
  const cards: LibraryFiles['cards'] = []
  for (const f of Object.values(zip.files)) {
    const m = /^cards\/([^/\\]+\.md)$/.exec(f.name)
    if (m) cards.push({ name: m[1], text: await f.async('string') })
  }
  if (cards.length !== snap.cards) throw new SyncError('這份檔案的內容不完整,沒有載入。')
  return { cards, indexText: await index.async('string') }
}
