// 同步資料夾的版本判斷(2026-12-30,從 AI NOTE 的 library_sync.py 搬過來)。純邏輯,不碰檔案。
//
// 同步資料夾裡放的是「寫好就不再改的完整快照」,每份記得自己的祖先(ancestors),靠它分辨:
// - 對方的快照是從我這份長出來的,我沒改過 → 可以載入(remote_newer)
// - 兩邊都改過、或沒有共同來源 → 一定問使用者,不自動合併(conflict)
// - 只有我改過 → 寫一份新的(local_changed)

export type Snapshot = {
  app: 'ouji-sync'
  format: number
  schemaVersion: number
  id: string
  ancestors: string[]
  deviceName: string
  createdAt: number
  size: number
  sha256: string
  // 內容指紋(syncFingerprint.ts)。兩台內容一模一樣時靠它直接接上,不必問使用者
  fp: string
  cards: number
  placements: number
  // 衝突時沒被選的那份:永遠留著,要救得回來
  kept?: boolean
  supersededBy?: string
}

export type SyncBase = {
  baseId: string | null
  baseFp: string | null
}

export type LocalSide = {
  fp: string
  // 空的,或只有沒動過的歡迎卡
  empty: boolean
  // 上次同步時有東西,這次開起來忽然不見了(檔案被刪、index.json 壞掉)
  lost: boolean
}

export type Verdict =
  | { state: 'empty' | 'synced' | 'local_changed' }
  // same:內容跟對方一樣,只要把基準接過去
  | { state: 'same' | 'remote_newer' | 'conflict'; remote: Snapshot }

// 沒有被任何一份取代的快照。正常只有一份;兩台各寫各的就會有兩份
export function heads(snaps: Snapshot[]): Snapshot[] {
  const replaced = new Set(snaps.flatMap((s) => s.ancestors))
  return snaps.filter((s) => !replaced.has(s.id) && !s.supersededBy)
}

export function decide(snaps: Snapshot[], base: SyncBase, local: LocalSide): Verdict {
  const { baseId } = base
  const dirty = local.fp !== base.baseFp
  const tops = heads(snaps)
  const newest = tops[tops.length - 1]
  if (!newest) return { state: local.empty ? 'empty' : 'local_changed' }
  if (tops.length === 1 && newest.id !== baseId && newest.fp === local.fp) {
    return { state: 'same', remote: newest }
  }
  // 這台的資料忽然不見:不能把空的寫出去蓋掉大家的
  if (local.lost && dirty) return { state: 'conflict', remote: newest }

  const others = tops.filter((s) => s.id !== baseId)
  const remote = others[others.length - 1]
  if (!remote) return { state: dirty ? 'local_changed' : 'synced' }
  if (!baseId) return { state: local.empty && others.length === 1 ? 'remote_newer' : 'conflict', remote }
  if (others.length !== tops.length || others.length > 1) return { state: 'conflict', remote }

  const lineage = new Set([remote.id, ...remote.ancestors])
  const mine = snaps.find((s) => s.id === baseId)
  const grownFromMine =
    lineage.has(baseId) || (mine?.supersededBy !== undefined && lineage.has(mine.supersededBy))
  return { state: grownFromMine && !dirty ? 'remote_newer' : 'conflict', remote }
}
