import type { Card } from '../store/cardStore'
import { buildCardFile, parseCardFile } from './cardFileCodec'

// 卡片版本紀錄(2026-11-01,多米核准,計畫見 .vibe/計畫-版本紀錄.md)。
// 覆寫 cards/<id>.md 之前,把「上一次寫進磁碟的樣子」另存到 .versions/<id>/<毫秒>.md,
// 內容跟卡片檔同格式 —— app 死了用記事本也拿得回舊版(CLAUDE.md §0 第 4 條)。
//
// 為什麼要節流:編輯中每 5 秒 checkpoint 一次、換色拖格子也整檔重寫,
// 每寫一次存一版的話 20 版兩分鐘就洗光。所以只有 md 真的變了、且距上一版超過 10 分鐘才存。
// 還原與刪卡不看 10 分鐘(那兩個時機最可能需要退路)。
//
// fs 用注入的:fsAdapter 傳真的 plugin-fs,測試傳記憶體假檔;也避開跟 fsAdapter 互相 import

export const VERSION_MIN_GAP_MS = 10 * 60 * 1000
export const VERSION_LIMIT = 20
// 刪掉的卡,版本資料夾留 30 天(以最新一版的時間算)後在開機時清掉
export const ORPHAN_KEEP_MS = 30 * 24 * 60 * 60 * 1000

export type VersionFs = {
  readDir(path: string): Promise<{ name: string; isFile: boolean; isDirectory: boolean }[]>
  mkdir(path: string, opts: { recursive: boolean }): Promise<void>
  remove(path: string, opts?: { recursive: boolean }): Promise<void>
  readTextFile(path: string): Promise<string>
  writeTextFile(path: string, contents: string): Promise<void>
}

export type CardVersion = {
  savedAt: number
  card: Card
}

// rel 用 / 分隔,回傳原生分隔符的絕對路徑(就是 fsAdapter 的 abs)
type Abs = (rel: string) => Promise<string>

function tsOf(name: string): number | null {
  const m = /^(\d+)\.md$/.exec(name)
  return m ? Number(m[1]) : null
}

export function createCardVersions(fs: VersionFs, abs: Abs, dir: string, now: () => number = Date.now) {
  // 上一次寫進磁碟的卡(載入時的版本,或之後每次寫完的版本);存版存的就是它
  const lastWritten = new Map<string, Card>()
  // 每張卡最新一版的時間。沒有這筆就去讀資料夾,app 重開後節流才接得上
  const lastSavedAt = new Map<string, number>()
  const lastSavedMd = new Map<string, string>()

  async function listTimes(id: string): Promise<number[]> {
    const entries = await fs.readDir(await abs(`${dir}/${id}`)).catch(() => [])
    return entries
      .filter((e) => e.isFile)
      .map((e) => tsOf(e.name))
      .filter((t): t is number => t !== null)
      .sort((a, b) => a - b)
  }

  async function newestAt(id: string): Promise<number> {
    const cached = lastSavedAt.get(id)
    if (cached !== undefined) return cached
    const times = await listTimes(id)
    const t = times.length > 0 ? times[times.length - 1] : 0
    lastSavedAt.set(id, t)
    return t
  }

  async function write(card: Card): Promise<void> {
    if (lastSavedMd.get(card.id) === card.md) return
    // 同一毫秒存兩版會撞名,往後推一毫秒
    const at = Math.max(now(), (await newestAt(card.id)) + 1)
    await fs.mkdir(await abs(`${dir}/${card.id}`), { recursive: true })
    await fs.writeTextFile(await abs(`${dir}/${card.id}/${at}.md`), buildCardFile(card))
    lastSavedAt.set(card.id, at)
    lastSavedMd.set(card.id, card.md)
    const times = await listTimes(card.id)
    for (const t of times.slice(0, Math.max(0, times.length - VERSION_LIMIT))) {
      await fs.remove(await abs(`${dir}/${card.id}/${t}.md`))
    }
  }

  // 存版失敗不能擋住卡片本身的寫入:卡片檔才是真相,版本只是退路
  async function safely(label: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn()
    } catch (err) {
      console.warn(`[cardVersions] ${label} 失敗`, err)
    }
  }

  return {
    noteLoaded(cards: Card[]): void {
      for (const c of cards) lastWritten.set(c.id, c)
    },

    // saveCards 覆寫卡片檔之前呼叫
    beforeWrite(next: Card): Promise<void> {
      return safely('存版', async () => {
        const prev = lastWritten.get(next.id)
        if (!prev || prev.md === next.md) return
        if (now() - (await newestAt(next.id)) < VERSION_MIN_GAP_MS) return
        await write(prev)
      })
    },

    noteWritten(card: Card): void {
      lastWritten.set(card.id, card)
    },

    // saveCards 刪卡片檔之前呼叫:不看 10 分鐘,留最後一版
    beforeDelete(id: string): Promise<void> {
      return safely('刪卡前存版', async () => {
        const prev = lastWritten.get(id)
        lastWritten.delete(id)
        if (prev) await write(prev)
      })
    },

    // 還原舊版之前把現在的樣子存一版(傳 store 裡的卡:磁碟可能還落後 1 秒防抖)
    snapshotNow(card: Card): Promise<void> {
      return safely('還原前存版', () => write(card))
    },

    // 新的在前。讀不出來的檔(寫到一半、被手動改壞)跳過
    async list(id: string): Promise<CardVersion[]> {
      const out: CardVersion[] = []
      for (const t of (await listTimes(id)).reverse()) {
        const raw = await fs.readTextFile(await abs(`${dir}/${id}/${t}.md`)).catch(() => null)
        const card = raw === null ? null : parseCardFile(id, raw)
        if (card) out.push({ savedAt: t, card })
      }
      return out
    },

    // 開機時清掉刪除超過 30 天的卡的版本資料夾。呼叫端要確定卡片全讀成功才叫,
    // 不然讀失敗的卡會被當成「已刪除」(2026-09-04 事故的同一類錯)
    pruneOrphans(liveIds: ReadonlySet<string>): Promise<void> {
      return safely('清理舊版本', async () => {
        const entries = await fs.readDir(await abs(dir)).catch(() => [])
        for (const e of entries) {
          if (!e.isDirectory || liveIds.has(e.name)) continue
          const times = await listTimes(e.name)
          const newest = times.length > 0 ? times[times.length - 1] : 0
          if (now() - newest > ORPHAN_KEEP_MS) {
            await fs.remove(await abs(`${dir}/${e.name}`), { recursive: true })
          }
        }
      })
    },
  }
}

export type CardVersions = ReturnType<typeof createCardVersions>
