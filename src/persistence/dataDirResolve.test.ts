import { describe, it, expect, beforeEach, vi } from 'vitest'

// 「筆記資料夾在哪」的解析與舊資料搬遷。
// 這段直接決定使用者的筆記讀不讀得到,2026-09-02 出過一次真事故
// (覆蓋安裝把 %APPDATA%\<identifier> 整包刪掉),所以用記憶體 fs 把每條路徑鎖住。

const mem = vi.hoisted(() => {
  const files = new Map<string, string>()
  const dirs = new Set<string>()
  return { files, dirs, reset() { files.clear(); dirs.clear() } }
})

vi.mock('@tauri-apps/plugin-fs', () => ({
  // 真實 fs 裡「有檔案在底下」就代表資料夾存在,記憶體版也要這樣才測得準
  exists: async (p: string) =>
    mem.files.has(p) ||
    mem.dirs.has(p) ||
    [...mem.files.keys()].some((f) => f.startsWith(p + '/')),
  mkdir: async (p: string) => {
    mem.dirs.add(p)
  },
  readDir: async (p: string) => {
    const prefix = p.endsWith('/') ? p : p + '/'
    const out: { name: string; isFile: boolean; isDirectory: boolean }[] = []
    for (const f of mem.files.keys()) {
      if (!f.startsWith(prefix)) continue
      const rest = f.slice(prefix.length)
      if (rest.includes('/')) continue
      out.push({ name: rest, isFile: true, isDirectory: false })
    }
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
  copyFile: async (a: string, b: string) => {
    const v = mem.files.get(a)
    if (v === undefined) throw new Error(`no such file: ${a}`)
    mem.files.set(b, v)
  },
  remove: async (p: string) => {
    mem.files.delete(p)
  },
}))
vi.mock('@tauri-apps/api/path', () => ({
  homeDir: async () => '/home/domi',
  appDataDir: async () => '/appdata/tw.domi.cardbox',
}))

const NEW = '/home/domi/Topoi/cardbox'
const OLD = '/appdata/tw.domi.cardbox/cardbox'

// node 測試環境沒有 localStorage;程式端是 try/catch 容錯,這裡給個最小替身
// 才測得到「自訂資料夾優先」那條路徑
function stubLocalStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  ;(globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage
}

async function fresh() {
  vi.resetModules()
  return import('./defaultDataDir')
}

function seedOldHome() {
  mem.files.set(`${OLD}/index.json`, '{"schemaVersion":2,"placements":[]}')
  mem.files.set(`${OLD}/cards/a.md`, '# 卡片 A')
  mem.files.set(`${OLD}/cards/b.md`, '# 卡片 B')
  mem.files.set(`${OLD}/embeddings.json`, '{"embeddings":[]}')
}

describe('資料夾解析與舊資料搬遷', () => {
  beforeEach(() => {
    mem.reset()
    stubLocalStorage()
  })

  it('舊家有資料、新家還沒有 → 整包搬到 $HOME/Topoi,舊家原封不動留著當備份', async () => {
    seedOldHome()
    const { migrateLegacyDataIfNeeded } = await fresh()
    expect(await migrateLegacyDataIfNeeded()).toBe(true)

    expect(mem.files.get(`${NEW}/cards/a.md`)).toBe('# 卡片 A')
    expect(mem.files.get(`${NEW}/cards/b.md`)).toBe('# 卡片 B')
    expect(mem.files.has(`${NEW}/index.json`)).toBe(true)
    expect(mem.files.has(`${NEW}/embeddings.json`)).toBe(true)
    // 舊家不刪
    expect(mem.files.has(`${OLD}/index.json`)).toBe(true)
    expect(mem.files.has(`${OLD}/cards/a.md`)).toBe(true)
  })

  it('新家已經有資料 → 不搬,絕不用舊資料蓋掉新資料', async () => {
    seedOldHome()
    mem.files.set(`${NEW}/index.json`, '{"schemaVersion":2,"placements":[{"cardId":"new"}]}')
    mem.files.set(`${NEW}/cards/a.md`, '# 新家的 A')
    const { migrateLegacyDataIfNeeded } = await fresh()
    expect(await migrateLegacyDataIfNeeded()).toBe(false)
    expect(mem.files.get(`${NEW}/cards/a.md`)).toBe('# 新家的 A')
  })

  it('舊家沒資料(全新安裝)→ 不搬', async () => {
    const { migrateLegacyDataIfNeeded } = await fresh()
    expect(await migrateLegacyDataIfNeeded()).toBe(false)
    expect(mem.files.has(`${NEW}/index.json`)).toBe(false)
  })

  it('resolveDataBase:沒有任何設定 → $HOME/Topoi', async () => {
    const { resolveDataBase } = await fresh()
    expect(await resolveDataBase()).toBe('/home/domi/Topoi')
  })

  it('resolveDataBase:自訂資料夾優先,且不觸發搬遷', async () => {
    seedOldHome()
    stubLocalStorage({ 'cardbox.dataDir': '/d/GoogleDrive/我的筆記' })
    const { resolveDataBase } = await fresh()
    expect(await resolveDataBase()).toBe('/d/GoogleDrive/我的筆記')
    expect(mem.files.has(`${NEW}/index.json`)).toBe(false)
  })

  it('localStorage 被清掉,但指標檔還在新家 → 仍然回到自訂資料夾', async () => {
    mem.files.set(`${NEW}/data-dir-pointer.txt`, '/d/GoogleDrive/我的筆記')
    const { resolveDataBase } = await fresh()
    expect(await resolveDataBase()).toBe('/d/GoogleDrive/我的筆記')
  })

  it('指標檔只留在舊家(舊版升上來)→ 也讀得到', async () => {
    mem.files.set(`${OLD}/data-dir-pointer.txt`, '/d/GoogleDrive/我的筆記')
    const { resolveDataBase } = await fresh()
    expect(await resolveDataBase()).toBe('/d/GoogleDrive/我的筆記')
  })
})
