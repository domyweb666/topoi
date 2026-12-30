// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 兩台電腦輪流用的完整流程。記憶體檔案系統裡有 /A、/B 兩個家目錄和共用的 /cloud,
// 「換一台」= 換家目錄 + 重新載入所有模組,跑的是真的 fsAdapter / 同步引擎。

const mem = vi.hoisted(() => ({
  files: new Map<string, string | Uint8Array>(),
  dirs: new Set<string>(),
  home: '/A',
  failWrites: '',
}))

vi.mock('@tauri-apps/plugin-fs', () => {
  const get = (p: string) => {
    const v = mem.files.get(p)
    if (v === undefined) throw new Error(`no such file: ${p}`)
    return v
  }
  const put = (p: string, v: string | Uint8Array) => {
    if (mem.failWrites && p.includes(mem.failWrites)) throw new Error('disk full')
    mem.files.set(p, v)
  }
  const text = (v: string | Uint8Array) => (typeof v === 'string' ? v : new TextDecoder().decode(v))
  const bytes = (v: string | Uint8Array) => (typeof v === 'string' ? new TextEncoder().encode(v) : v)
  return {
    exists: async (p: string) =>
      mem.files.has(p) || mem.dirs.has(p) || [...mem.files.keys()].some((f) => f.startsWith(p + '/')),
    mkdir: async (p: string) => void mem.dirs.add(p),
    readDir: async (p: string) => {
      const out = new Map<string, { name: string; isFile: boolean; isDirectory: boolean }>()
      for (const f of [...mem.files.keys(), ...[...mem.dirs].map((d) => d + '/')]) {
        if (!f.startsWith(p + '/')) continue
        const [name, ...rest] = f.slice(p.length + 1).split('/')
        if (name) out.set(name, { name, isFile: rest.length === 0, isDirectory: rest.length > 0 })
      }
      return [...out.values()]
    },
    readTextFile: async (p: string) => text(get(p)),
    readFile: async (p: string) => bytes(get(p)),
    writeTextFile: async (p: string, c: string) => put(p, c),
    writeFile: async (p: string, c: Uint8Array) => put(p, c),
    stat: async (p: string) => ({ size: bytes(get(p)).length, mtime: new Date() }),
    rename: async (a: string, b: string) => {
      put(b, get(a))
      mem.files.delete(a)
    },
    copyFile: async (a: string, b: string) => put(b, get(a)),
    remove: async (p: string) => {
      for (const f of [...mem.files.keys()]) if (f === p || f.startsWith(p + '/')) mem.files.delete(f)
      for (const d of [...mem.dirs]) if (d === p || d.startsWith(p + '/')) mem.dirs.delete(d)
    },
  }
})
vi.mock('@tauri-apps/api/path', () => ({
  appDataDir: async () => `${mem.home}/appdata`,
  homeDir: async () => mem.home,
}))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1.0.0' }))
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async () => ({ deviceName: `電腦${mem.home.slice(1)}`, folders: [{ name: 'Dropbox', path: '/cloud' }] }),
}))
vi.mock('../search/semantic', () => ({ stopBackgroundEmbedding: vi.fn() }))
vi.mock('../app/dialogStore', () => ({ appToast: vi.fn() }))

const reload = vi.fn()
// 換一台之前先停掉上一台的自動存檔,不然它的計時器會寫進下一台的檔案
let stopPrevious = () => {}
const SYNC = '/cloud/藕記同步/cardbox'

// 打開某一台的藕記
async function boot(home: string) {
  stopPrevious()
  mem.home = home
  vi.resetModules()
  const { fsAdapter } = await import('./fsAdapter')
  const { useCardStore } = await import('../store/cardStore')
  const { useLinkStore } = await import('../link/linkStore')
  const { useSectionStore } = await import('../section/sectionStore')
  const engine = await import('./syncEngine')
  const setup = await import('./syncSetup')
  const { useSyncStore } = await import('./syncStore')
  const autosave = await import('./autosave')
  const data = await fsAdapter.loadAll()
  useCardStore.getState().hydrate(data.cards, data.placements)
  useLinkStore.getState().hydrate(data.links)
  useSectionStore.getState().hydrate(data.sections)
  engine.startSync(data.readFailures ?? 0)
  autosave.startAutosave()
  stopPrevious = autosave.stopAutosave
  const app = {
    phase: () => useSyncStore.getState().phase,
    view: () => useSyncStore.getState(),
    settle: () => vi.waitFor(() => expect(['checking']).not.toContain(useSyncStore.getState().phase)),
    enable: async () => {
      const moved = await setup.enableSync('/cloud')
      if (!moved) await engine.syncNow()
      return moved
    },
    now: () => engine.syncNow(),
    add: (id: string, md: string) =>
      useCardStore
        .getState()
        .addCard(
          { id, md, metadata: {}, createdAt: 1, updatedAt: 1 },
          { cardId: id, x: 10, y: 20, width: 480, height: 320 },
        ),
    edit: (id: string, md: string) => useCardStore.getState().updateMd(id, md),
    fit: (id: string, h: number) => useCardStore.getState().resizePlacement(id, 480, h),
    link: (a: string, b: string) =>
      useLinkStore.getState().addLink({ id: `${a}-${b}`, fromId: a, toId: b, type: 'manual', createdAt: 1 }),
    links: () => useLinkStore.getState().links.size,
    md: (id: string) => useCardStore.getState().cards.get(id)?.md,
    ids: () => [...useCardStore.getState().cards.keys()].sort(),
    resolve: (action: 'load' | 'keep_local') =>
      engine.resolveSync(action, useSyncStore.getState().remote?.id ?? ''),
    close: async () => {
      await autosave.flushNow()
      await engine.syncBeforeClose()
      autosave.stopAutosave()
    },
  }
  await new Promise((r) => setTimeout(r, 0))
  await app.settle()
  return app
}

const snapshots = () => [...mem.files.keys()].filter((f) => f.startsWith(SYNC) && f.endsWith('.zip'))
const localZips = (home: string) =>
  [...mem.files.keys()].filter((f) => f.startsWith(`${home}/Topoi/cardbox/backups/sync-conflict-`))

// A 有一張卡並開了同步,B 是全新的、接上後載入了 A 的
async function pair() {
  const a = await boot('/A')
  a.add('c1', '# 第一張')
  await a.enable()
  await a.close()
  const b = await boot('/B')
  await b.enable()
  expect(b.phase()).toBe('remote_newer')
  await b.resolve('load')
  return boot('/B')
}

beforeEach(() => {
  stopPrevious()
  mem.files.clear()
  mem.dirs.clear()
  mem.failWrites = ''
  localStorage.clear()
  reload.mockClear()
  Object.assign(window, { __TAURI_INTERNALS__: {} })
  vi.spyOn(window.location, 'reload').mockImplementation(reload)
})

describe('兩台電腦輪流用', () => {
  it('新的一台載入後內容一樣,而且不會被當成改過', async () => {
    const b = await pair()
    expect(b.md('c1')).toBe('# 第一張')
    expect(b.phase()).toBe('synced')
    expect(snapshots()).toHaveLength(1)
  })

  it('B 改完關掉,A 打開可以直接載入', async () => {
    const b = await pair()
    b.add('c2', '\n\n開頭有空行的卡')
    b.link('c1', 'c2')
    await b.close()
    let a = await boot('/A')
    expect(a.phase()).toBe('remote_newer')
    expect(a.view().remote?.deviceName).toBe('電腦B')
    await a.resolve('load')
    a = await boot('/A')
    expect(a.ids()).toEqual(['c1', 'c2'])
    expect(a.links()).toBe(1)
    expect(a.phase()).toBe('synced')
    await a.close()
    expect(snapshots()).toHaveLength(2)
  })

  it('光是看卡片造成的自動卡高變化不算改過', async () => {
    const b = await pair()
    b.fit('c1', 999)
    await b.now()
    expect(b.phase()).toBe('synced')
  })

  it('兩台都改過:選另一台的,這台的留成可以匯入的 zip', async () => {
    const b = await pair()
    b.edit('c1', 'B 改的')
    await b.close()
    let a = await boot('/A')
    a.edit('c1', 'A 改的')
    await a.now()
    expect(a.phase()).toBe('conflict')
    expect(snapshots()).toHaveLength(2)
    await a.resolve('load')
    expect(reload).toHaveBeenCalled()
    const { default: JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(mem.files.get(localZips('/A')[0]) as Uint8Array)
    expect(await zip.file('cards/c1.md')?.async('string')).toContain('A 改的')
    a = await boot('/A')
    expect(a.md('c1')).toBe('B 改的')
    expect(a.phase()).toBe('synced')
  })

  it('兩台都改過:選這台的,另一台下次打開可以直接換過來', async () => {
    let b = await pair()
    b.edit('c1', 'B 改的')
    await b.close()
    const a = await boot('/A')
    a.edit('c1', 'A 改的')
    await a.now()
    await a.resolve('keep_local')
    expect(a.phase()).toBe('synced')
    expect(snapshots()).toHaveLength(3)
    b = await boot('/B')
    expect(b.phase()).toBe('remote_newer')
    await b.resolve('load')
    b = await boot('/B')
    expect(b.md('c1')).toBe('A 改的')
  })
})

describe('不能把壞掉的資料寫出去', () => {
  it('這台的卡片忽然不見:要問,重開之後補了新卡也還是要問', async () => {
    const b = await pair()
    await b.close()
    for (const f of [...mem.files.keys()]) if (f.startsWith('/B/Topoi/cardbox/cards/')) mem.files.delete(f)
    let again = await boot('/B')
    expect(again.phase()).toBe('conflict')
    again.add('new', '新的')
    await again.close()
    again = await boot('/B')
    expect(again.phase()).toBe('conflict')
    expect(snapshots()).toHaveLength(1)
  })

  it('雲端還沒傳完:說明讀不懂、zip 大小不對,都先等', async () => {
    const b = await pair()
    await b.close()
    mem.files.set(`${SYNC}/${'a'.repeat(32)}.json`, '{"app":"ouji-')
    const a = await boot('/A')
    a.edit('c1', '改')
    await a.now()
    expect(a.phase()).toBe('error')
    expect(snapshots()).toHaveLength(1)
    mem.files.delete(`${SYNC}/${'a'.repeat(32)}.json`)
    mem.files.set(snapshots()[0], new Uint8Array(3))
    const c = await boot('/C')
    await c.enable()
    expect(c.phase()).toBe('downloading')
  })

  it('同步資料夾不見了:報錯,不自己建一個空的', async () => {
    const b = await pair()
    for (const f of [...mem.files.keys()]) if (f.startsWith('/cloud')) mem.files.delete(f)
    mem.dirs.clear()
    b.edit('c1', '改')
    await b.now()
    expect(b.phase()).toBe('error')
    expect(snapshots()).toHaveLength(0)
  })

  it('載入前的備份做不成:什麼都不動', async () => {
    const b = await pair()
    b.edit('c1', 'B 改的')
    await b.close()
    const a = await boot('/A')
    reload.mockClear()
    mem.failWrites = '/A/Topoi/cardbox/backups/'
    await a.resolve('load')
    expect(a.phase()).toBe('error')
    expect(mem.files.get('/A/Topoi/cardbox/cards/c1.md')).toContain('第一張')
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('以前把資料夾直接指到雲端的人', () => {
  it('開同步時搬回本機,雲端那份留著', async () => {
    localStorage.setItem('cardbox.dataDir', '/cloud/筆記')
    let a = await boot('/A')
    a.add('c1', '舊的用法')
    mem.files.set('/cloud/筆記/cardbox/.versions/c1/5.md', '舊版')
    expect(await a.enable()).toBe(true)
    expect(localStorage.getItem('cardbox.dataDir')).toBeNull()
    expect(mem.files.has('/A/Topoi/cardbox/.versions/c1/5.md')).toBe(true)
    expect(mem.files.has('/cloud/筆記/cardbox/cards/c1.md')).toBe(true)
    a = await boot('/A')
    expect(a.md('c1')).toBe('舊的用法')
    await a.now()
    expect(a.phase()).toBe('synced')
    expect(snapshots()).toHaveLength(1)
  })

  it('家裡已經有另一份資料:不蓋它,放到旁邊', async () => {
    mem.files.set('/A/Topoi/cardbox/index.json', '{"別的":1}')
    localStorage.setItem('cardbox.dataDir', '/cloud/筆記')
    const a = await boot('/A')
    a.add('c1', '雲端那份')
    await a.enable()
    expect(mem.files.get('/A/Topoi/cardbox/index.json')).toBe('{"別的":1}')
    expect(localStorage.getItem('cardbox.dataDir')).toMatch(/^\/A\/Topoi-\d{8}-\d{6}$/)
  })
})
