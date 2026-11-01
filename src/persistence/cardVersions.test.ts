import { describe, expect, it } from 'vitest'
import type { Card } from '../store/cardStore'
import {
  createCardVersions,
  ORPHAN_KEEP_MS,
  VERSION_LIMIT,
  VERSION_MIN_GAP_MS,
  type VersionFs,
} from './cardVersions'

// 記憶體假檔:路徑 → 內容;資料夾從檔案路徑推出來,mkdir 不用真的記
function memFs() {
  const files = new Map<string, string>()
  const fs: VersionFs = {
    async readDir(path) {
      const prefix = path + '/'
      const names = new Map<string, boolean>()
      for (const p of files.keys()) {
        if (!p.startsWith(prefix)) continue
        const rest = p.slice(prefix.length)
        const slash = rest.indexOf('/')
        names.set(slash < 0 ? rest : rest.slice(0, slash), slash < 0)
      }
      if (names.size === 0) throw new Error('ENOENT')
      return [...names].map(([name, isFile]) => ({ name, isFile, isDirectory: !isFile }))
    },
    async mkdir() {},
    async remove(path) {
      for (const p of [...files.keys()]) if (p === path || p.startsWith(path + '/')) files.delete(p)
    },
    async readTextFile(path) {
      const v = files.get(path)
      if (v === undefined) throw new Error('ENOENT')
      return v
    },
    async writeTextFile(path, contents) {
      files.set(path, contents)
    },
  }
  return { fs, files }
}

function card(id: string, md: string, updatedAt = 1): Card {
  return { id, md, metadata: {}, createdAt: 1, updatedAt }
}

function setup(start = 1_000_000_000_000) {
  const { fs, files } = memFs()
  let t = start
  const v = createCardVersions(fs, async (rel) => rel, 'v', () => t)
  return { v, files, tick: (ms: number) => (t += ms), now: () => t }
}

describe('cardVersions', () => {
  it('md 沒變(只改顏色、格子高度)不存版', async () => {
    const { v, files } = setup()
    v.noteLoaded([card('a', '# 舊')])
    await v.beforeWrite({ ...card('a', '# 舊'), metadata: { color: 'red' } })
    expect(files.size).toBe(0)
  })

  it('md 變了存「改之前」那版;10 分鐘內再改不重存,過了才存', async () => {
    const { v, files, tick } = setup()
    v.noteLoaded([card('a', '第一版')])

    await v.beforeWrite(card('a', '第二版'))
    v.noteWritten(card('a', '第二版'))
    expect([...files.values()]).toHaveLength(1)
    expect([...files.values()][0]).toContain('第一版')

    tick(VERSION_MIN_GAP_MS - 1)
    await v.beforeWrite(card('a', '第三版'))
    v.noteWritten(card('a', '第三版'))
    expect(files.size).toBe(1)

    tick(2)
    await v.beforeWrite(card('a', '第四版'))
    const list = await v.list('a')
    expect(list.map((x) => x.card.md)).toEqual(['第三版', '第一版'])
  })

  it('app 重開後節流照資料夾裡最新一版算', async () => {
    const { fs, files } = memFs()
    let t = 5_000_000
    const first = createCardVersions(fs, async (r) => r, 'v', () => t)
    first.noteLoaded([card('a', 'A')])
    await first.beforeWrite(card('a', 'B'))

    t += 60_000
    const second = createCardVersions(fs, async (r) => r, 'v', () => t)
    second.noteLoaded([card('a', 'B')])
    await second.beforeWrite(card('a', 'C'))
    expect(files.size).toBe(1)
  })

  it(`存第 ${VERSION_LIMIT + 1} 版時刪掉最舊的`, async () => {
    const { v, tick } = setup()
    v.noteLoaded([card('a', 'v0')])
    for (let i = 1; i <= VERSION_LIMIT + 1; i++) {
      await v.beforeWrite(card('a', `v${i}`))
      v.noteWritten(card('a', `v${i}`))
      tick(VERSION_MIN_GAP_MS)
    }
    const list = await v.list('a')
    expect(list).toHaveLength(VERSION_LIMIT)
    expect(list[list.length - 1].card.md).toBe('v1')
    expect(list[0].card.md).toBe(`v${VERSION_LIMIT}`)
  })

  it('還原前強制存現在的樣子,不看 10 分鐘', async () => {
    const { v } = setup()
    v.noteLoaded([card('a', '原本')])
    await v.beforeWrite(card('a', '改過'))
    v.noteWritten(card('a', '改過'))
    await v.snapshotNow(card('a', '改過'))
    expect((await v.list('a')).map((x) => x.card.md)).toEqual(['改過', '原本'])
  })

  it('刪卡存最後一版;30 天內開機不清,超過才清,活著的卡不碰', async () => {
    const { v, tick } = setup()
    v.noteLoaded([card('a', '要刪的卡'), card('b', 'B')])
    await v.beforeDelete('a')
    await v.beforeWrite(card('b', 'B2'))

    tick(ORPHAN_KEEP_MS - 1000)
    await v.pruneOrphans(new Set(['b']))
    expect(await v.list('a')).toHaveLength(1)

    tick(ORPHAN_KEEP_MS)
    await v.pruneOrphans(new Set(['b']))
    expect(await v.list('a')).toHaveLength(0)
    expect(await v.list('b')).toHaveLength(1)
  })

  it('存版失敗不擋卡片寫入', async () => {
    const { fs } = memFs()
    fs.writeTextFile = async () => {
      throw new Error('磁碟滿')
    }
    const v = createCardVersions(fs, async (r) => r, 'v', () => 1e12)
    v.noteLoaded([card('a', 'A')])
    await expect(v.beforeWrite(card('a', 'B'))).resolves.toBeUndefined()
  })
})
