import { describe, it, expect, beforeEach, vi } from 'vitest'
import { f32ToB64 } from './cardFileCodec'

// H10 migration 測試:schema v1(embeddings 內嵌 index.json)→ v2(獨立 embeddings.json)。
// @tauri-apps 的 fs / path / app 全部 mock 成記憶體檔案系統,直接跑真的 fsAdapter 邏輯。

const mem = vi.hoisted(() => {
  const files = new Map<string, string>()
  const dirs = new Set<string>()
  return {
    files,
    dirs,
    reset() {
      files.clear()
      dirs.clear()
    },
  }
})

vi.mock('@tauri-apps/plugin-fs', () => {
  const listChildren = (p: string) => {
    const prefix = p.endsWith('/') ? p : p + '/'
    const seen = new Set<string>()
    const out: { name: string; isFile: boolean; isDirectory: boolean }[] = []
    for (const f of mem.files.keys()) {
      if (!f.startsWith(prefix)) continue
      const rest = f.slice(prefix.length)
      const first = rest.split('/')[0]
      if (seen.has(first)) continue
      seen.add(first)
      out.push({ name: first, isFile: !rest.includes('/'), isDirectory: rest.includes('/') })
    }
    for (const d of mem.dirs) {
      if (!d.startsWith(prefix)) continue
      const first = d.slice(prefix.length).split('/')[0]
      if (!first || seen.has(first)) continue
      seen.add(first)
      out.push({ name: first, isFile: false, isDirectory: true })
    }
    return out
  }
  return {
    exists: async (p: string) => mem.files.has(p) || mem.dirs.has(p),
    mkdir: async (p: string) => {
      mem.dirs.add(p)
    },
    readDir: async (p: string) => {
      const out = listChildren(p)
      if (out.length === 0 && !mem.dirs.has(p)) throw new Error(`no such dir: ${p}`)
      return out
    },
    readTextFile: async (p: string) => {
      const v = mem.files.get(p)
      if (v === undefined) throw new Error(`no such file: ${p}`)
      return v
    },
    writeTextFile: async (p: string, c: string) => {
      mem.files.set(p, c)
    },
    rename: async (a: string, b: string) => {
      const v = mem.files.get(a)
      if (v === undefined) throw new Error(`no such file: ${a}`)
      mem.files.delete(a)
      mem.files.set(b, v)
    },
    copyFile: async (a: string, b: string) => {
      const v = mem.files.get(a)
      if (v === undefined) throw new Error(`no such file: ${a}`)
      mem.files.set(b, v)
    },
    remove: async (p: string, opts?: { recursive?: boolean }) => {
      mem.files.delete(p)
      mem.dirs.delete(p)
      if (opts?.recursive) {
        for (const f of [...mem.files.keys()]) if (f.startsWith(p + '/')) mem.files.delete(f)
        for (const d of [...mem.dirs]) if (d.startsWith(p + '/')) mem.dirs.delete(d)
      }
    },
  }
})
vi.mock('@tauri-apps/api/path', () => ({
  appDataDir: async () => '/appdata',
  homeDir: async () => '/home',
}))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '9.9.9-test' }))
// appToast 內部用 window.setTimeout,node 測試環境沒有 window;升級備份的 toast 不在驗證範圍
vi.mock('../app/dialogStore', () => ({ appToast: vi.fn() }))

// 2026-09-04 起預設資料夾是 $HOME/Topoi(mock 的 homeDir = /home)。
// 舊家 /appdata 在記憶體 fs 裡是空的,所以不會觸發搬遷,這組測試只驗 schema 升級。
const IDX = '/home/Topoi/cardbox/index.json'
const EMB = '/home/Topoi/cardbox/embeddings.json'

// fsAdapter 有模組級快取(indexCache / embCache / appDataBase),
// 每個測試都要 resetModules 拿全新實例
async function freshAdapter() {
  vi.resetModules()
  return import('./fsAdapter')
}

function v1Index(withEmbeddings: boolean) {
  return JSON.stringify({
    schemaVersion: 1,
    appVersion: '9.9.9-test', // 跟 mock getVersion 一致 → 不觸發 versionChanged,單測 schema 升級
    placements: [{ cardId: 'c1', x: 10, y: 20, width: 480, height: 320 }],
    links: [],
    sections: [],
    embeddings: withEmbeddings
      ? [
          {
            cardId: 'c1',
            mdHash: 'h1',
            generatedAt: 111,
            vecB64: f32ToB64(new Float32Array([0.25, -1, 3.5])),
          },
          {
            cardId: 'c2',
            mdHash: 'h2',
            generatedAt: 222,
            vecB64: f32ToB64(new Float32Array([7, 8, 9])),
          },
        ]
      : [],
  })
}

describe('fsAdapter schema v1 → v2 migration(H10)', () => {
  beforeEach(() => {
    mem.reset()
  })

  it('v1 index.json 的 embeddings 搬進 embeddings.json,index 重寫後不再帶 embeddings', async () => {
    mem.files.set(IDX, v1Index(true))
    const { fsAdapter, flushIndexNow, flushEmbeddingsNow } = await freshAdapter()

    const loaded = await fsAdapter.loadAll()
    expect(loaded.placements).toHaveLength(1)
    await flushIndexNow()
    await flushEmbeddingsNow()

    // embeddings.json 生出來了,兩筆都在
    const emb = JSON.parse(mem.files.get(EMB) ?? '{}') as {
      embeddings?: { cardId: string }[]
    }
    expect(emb.embeddings?.map((e) => e.cardId).sort()).toEqual(['c1', 'c2'])

    // index.json 重寫成 v2,embeddings 鍵消失、placements 原封不動
    const idx = JSON.parse(mem.files.get(IDX)!) as Record<string, unknown>
    expect(idx.schemaVersion).toBe(2)
    expect('embeddings' in idx).toBe(false)
    expect(idx.placements).toHaveLength(1)

    // 升級前有整包自動備份(防線 C),裡面是還沒動過的 v1 index
    const backup = [...mem.files.keys()].find(
      (p) => p.includes('/cardbox/backups/') && p.endsWith('index.json'),
    )
    expect(backup).toBeDefined()
    expect((JSON.parse(mem.files.get(backup!)!) as Record<string, unknown>).schemaVersion).toBe(1)

    // loadEmbeddings 從新家讀回,向量無損
    const rows = await fsAdapter.loadEmbeddings()
    const c1 = rows.find((r) => r.cardId === 'c1')
    expect(Array.from(c1?.vec ?? [])).toEqual([0.25, -1, 3.5])
  })

  it('v2 之後 saveEmbeddings 只動 embeddings.json,index.json 不再跟著重寫', async () => {
    mem.files.set(IDX, v1Index(false))
    const { fsAdapter, flushIndexNow, flushEmbeddingsNow } = await freshAdapter()
    await fsAdapter.loadAll()
    await flushIndexNow()
    await flushEmbeddingsNow()
    const idxAfterUpgrade = mem.files.get(IDX)

    await fsAdapter.saveEmbeddings(
      [{ cardId: 'c9', mdHash: 'h9', generatedAt: 999, vec: new Float32Array([1, 2]) }],
      [],
    )
    await flushEmbeddingsNow()

    const emb = JSON.parse(mem.files.get(EMB) ?? '{}') as {
      embeddings?: { cardId: string }[]
    }
    expect(emb.embeddings?.map((e) => e.cardId)).toEqual(['c9'])
    // index.json 內容一個位元組都沒變(H10 的重點:高頻 autosave 不再背著 embedding)
    expect(mem.files.get(IDX)).toBe(idxAfterUpgrade)
    expect('embeddings' in (JSON.parse(mem.files.get(IDX)!) as Record<string, unknown>)).toBe(false)
  })

  it('embeddings.json 壞掉不擋啟動:loadEmbeddings 回空陣列,壞的單筆會被略過', async () => {
    mem.files.set(IDX, v1Index(false).replace('"schemaVersion":1', '"schemaVersion":2'))
    mem.files.set(EMB, '{ not valid json')
    const first = await freshAdapter()
    await first.fsAdapter.loadAll()
    expect(await first.fsAdapter.loadEmbeddings()).toEqual([])

    // 單筆 vecB64 壞掉(非法 base64)只丟那一筆,好的照載(H7 的防線沿用到新家)
    mem.reset()
    mem.files.set(IDX, v1Index(false).replace('"schemaVersion":1', '"schemaVersion":2'))
    mem.files.set(
      EMB,
      JSON.stringify({
        embeddings: [
          { cardId: 'bad', mdHash: 'x', generatedAt: 1, vecB64: '@@not-base64@@' },
          {
            cardId: 'good',
            mdHash: 'y',
            generatedAt: 2,
            vecB64: f32ToB64(new Float32Array([4, 5])),
          },
        ],
      }),
    )
    const second = await freshAdapter()
    await second.fsAdapter.loadAll()
    const rows = await second.fsAdapter.loadEmbeddings()
    expect(rows.map((r) => r.cardId)).toEqual(['good'])
  })
})

// 2026-11-01 快照管線刪掉:開機時清舊版的 cardbox/snapshots/。recursive 刪資料夾,路徑一錯就是
// 2026-09-04 那種事故,所以鎖住「只動 snapshots/,卡片、index.json、備份一個都不碰」
describe('removeLegacySnapshots', () => {
  const CARD = '/home/Topoi/cardbox/cards/c1.md'
  const BACKUP = '/home/Topoi/cardbox/backups/upgrade-x/index.json'
  const SNAP_DIR = '/home/Topoi/cardbox/snapshots'
  const SNAP = `${SNAP_DIR}/c1/1715%40null%40false%40480x320.png`

  beforeEach(() => {
    mem.reset()
    mem.files.set(IDX, v1Index(false).replace('"schemaVersion":1', '"schemaVersion":2'))
    mem.files.set(CARD, '# 卡片一')
    mem.files.set(BACKUP, '{}')
  })

  it('整個 snapshots/ 刪掉,旁邊的資料原封不動', async () => {
    mem.dirs.add(SNAP_DIR)
    mem.dirs.add(`${SNAP_DIR}/c1`)
    mem.files.set(SNAP, 'png')
    const { removeLegacySnapshots } = await freshAdapter()

    expect(await removeLegacySnapshots()).toBe(true)
    expect(mem.files.has(SNAP)).toBe(false)
    expect([...mem.dirs].filter((d) => d.startsWith(SNAP_DIR))).toEqual([])
    expect(mem.files.get(CARD)).toBe('# 卡片一')
    expect(mem.files.has(IDX)).toBe(true)
    expect(mem.files.has(BACKUP)).toBe(true)
  })

  it('沒有舊資料夾就什麼都不做', async () => {
    const before = new Map(mem.files)
    const { removeLegacySnapshots } = await freshAdapter()

    expect(await removeLegacySnapshots()).toBe(false)
    expect(mem.files).toEqual(before)
  })
})
