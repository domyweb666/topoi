import { exists, mkdir, readDir, readFile, remove, stat, writeFile } from '@tauri-apps/plugin-fs'

// LOD snapshot 的 fs 讀寫(2026-06-27 從 fsAdapter.ts 拆出,§2.1 400 行上限)。
// snapshot 是「high-tier DOM 拍下來的 PNG」,跨重啟保留以免冷啟動重生 1000+ 張。
//
// 結構:<base>/cardbox/snapshots/<cardId>/<encoded-key-suffix>.png
//   key 是 `cardId@updatedAt@color@collapsed@WxH`(cardSnapshotCache.keyOf 保證)
//   suffix = encodeURIComponent(@ 之後的部分)
//
// 這層只認 `abs`(把 cardbox/... 相對路徑解析成原生分隔符絕對路徑)與 snapshots 根目錄,
// 完全不碰核心持久化(卡片 md / index.json),所以能獨立成檔。

type AbsFn = (rel: string) => Promise<string>

export function createFsSnapshots(abs: AbsFn, snapshotsDir: string) {
  function snapKeySuffix(key: string, cardId: string): string {
    // key 一定以 `${cardId}@` 開頭
    const rest = key.startsWith(`${cardId}@`) ? key.slice(cardId.length + 1) : key
    return encodeURIComponent(rest)
  }

  function snapDirOf(cardId: string): string {
    return `${snapshotsDir}/${cardId}`
  }

  function snapPath(key: string, cardId: string): string {
    return `${snapDirOf(cardId)}/${snapKeySuffix(key, cardId)}.png`
  }

  async function ensureSnapshotsRoot(): Promise<void> {
    if (!(await exists(await abs(snapshotsDir)))) {
      await mkdir(await abs(snapshotsDir), { recursive: true })
    }
  }

  async function ensureSnapDir(cardId: string): Promise<void> {
    await ensureSnapshotsRoot()
    const dir = snapDirOf(cardId)
    if (!(await exists(await abs(dir)))) {
      await mkdir(await abs(dir), { recursive: true })
    }
  }

  return {
    async getSnapshot(key: string): Promise<Blob | null> {
      // key 一定有 cardId@ 前綴
      const at = key.indexOf('@')
      if (at <= 0) return null
      const cardId = key.slice(0, at)
      const path = await abs(snapPath(key, cardId))
      try {
        if (!(await exists(path))) return null
        const bytes = await readFile(path)
        return new Blob([new Uint8Array(bytes)], { type: 'image/png' })
      } catch (err) {
        console.warn('[fsSnapshots] getSnapshot 讀檔失敗', path, err)
        return null
      }
    },

    async putSnapshot(key: string, cardId: string, blob: Blob): Promise<void> {
      await ensureSnapDir(cardId)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      await writeFile(await abs(snapPath(key, cardId)), bytes)
    },

    async deleteSnapshotsByCardExcept(cardId: string, keepKey: string): Promise<void> {
      const dir = snapDirOf(cardId)
      if (!(await exists(await abs(dir)))) return
      const keepSuffix = `${snapKeySuffix(keepKey, cardId)}.png`
      const entries = await readDir(await abs(dir)).catch(() => [])
      for (const entry of entries) {
        if (!entry.isFile || !entry.name?.endsWith('.png')) continue
        if (entry.name === keepSuffix) continue
        try {
          await remove(await abs(`${dir}/${entry.name}`))
        } catch (err) {
          console.warn('[fsSnapshots] deleteSnapshotsByCardExcept 刪檔失敗', entry.name, err)
        }
      }
    },

    async deleteSnapshotsByCard(cardId: string): Promise<void> {
      const dir = snapDirOf(cardId)
      const absDir = await abs(dir)
      if (!(await exists(absDir))) return
      // 整個 cardId 資料夾連同裡面所有 PNG 一起刪
      await remove(absDir, { recursive: true })
    },

    async listSnapshotCardIds(): Promise<string[]> {
      if (!(await exists(await abs(snapshotsDir)))) return []
      const entries = await readDir(await abs(snapshotsDir)).catch(() => [])
      // snapshots/ 下每個 cardId 一個子資料夾 → 過濾出資料夾(非 file)的 name
      return entries
        .filter((e) => !e.isFile && typeof e.name === 'string')
        .map((e) => e.name as string)
    },

    async enforceSnapshotBudget(
      maxBytes: number,
    ): Promise<{ deletedCards: number; freedBytes: number }> {
      if (!(await exists(await abs(snapshotsDir)))) return { deletedCards: 0, freedBytes: 0 }
      const dirEntries = (await readDir(await abs(snapshotsDir)).catch(() => [])).filter(
        (e) => !e.isFile && typeof e.name === 'string',
      )

      // 每張卡的資料夾:加總 PNG bytes、取最新 mtime 當 LRU key。
      // 每卡通常只有 1 張 PNG(舊版本在 setSnapshot 時已清),stat 量 ≈ 卡數,可接受。
      type DirStat = { cardId: string; bytes: number; mtime: number }
      const stats: DirStat[] = []
      let total = 0
      for (const d of dirEntries) {
        const cardId = d.name as string
        const dir = snapDirOf(cardId)
        const files = (await readDir(await abs(dir)).catch(() => [])).filter(
          (f) => f.isFile && f.name?.endsWith('.png'),
        )
        let bytes = 0
        let mtime = 0
        for (const f of files) {
          try {
            const info = await stat(await abs(`${dir}/${f.name}`))
            bytes += info.size
            const mt = info.mtime ? info.mtime.getTime() : 0
            if (mt > mtime) mtime = mt
          } catch {
            // stat 失敗就略過這檔的計量,不讓整個 GC 掛掉
          }
        }
        stats.push({ cardId, bytes, mtime })
        total += bytes
      }

      if (total <= maxBytes) return { deletedCards: 0, freedBytes: 0 }

      // 最久沒更新的先刪,刪到總量回到上限以下
      stats.sort((a, b) => a.mtime - b.mtime)
      let freed = 0
      let deleted = 0
      for (const s of stats) {
        if (total - freed <= maxBytes) break
        try {
          await remove(await abs(snapDirOf(s.cardId)), { recursive: true })
          freed += s.bytes
          deleted++
        } catch (err) {
          console.warn('[fsSnapshots] enforceSnapshotBudget 刪檔失敗', s.cardId, err)
        }
      }
      return { deletedCards: deleted, freedBytes: freed }
    },
  }
}
