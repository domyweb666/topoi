import { create } from 'zustand'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { getStorageAdapter } from '../persistence/db'
import type { EmbeddingRow } from '../persistence/db'

// 模型:Xenova/multilingual-e5-small。多語言、384 維、~110MB
// e5 慣例:document 前綴 "passage: ",query 前綴 "query: "
const MODEL_ID = 'Xenova/multilingual-e5-small'

// 狀態 store(給 UI 顯示載入中、進度等)
type SemanticStatusState = {
  modelLoading: boolean
  modelReady: boolean
  modelError: string | null
  // 首次下載模型進度 0–100(null = 沒在下載 / 已從快取載入,不顯示百分比)
  modelDownloadPct: number | null
  // 排隊 / 已完成數(背景 embedding 進度)
  queueRemaining: number
  embeddedCount: number
  setModelLoading: (b: boolean) => void
  setModelReady: (b: boolean) => void
  setModelError: (e: string | null) => void
  setModelDownloadPct: (n: number | null) => void
  setQueueRemaining: (n: number) => void
  setEmbeddedCount: (n: number) => void
}

export const useSemanticStatus = create<SemanticStatusState>((set) => ({
  modelLoading: false,
  modelReady: false,
  modelError: null,
  modelDownloadPct: null,
  queueRemaining: 0,
  embeddedCount: 0,
  setModelLoading: (b) => set({ modelLoading: b }),
  setModelReady: (b) => set({ modelReady: b }),
  setModelError: (e) => set({ modelError: e }),
  setModelDownloadPct: (n) => set({ modelDownloadPct: n }),
  setQueueRemaining: (n) => set({ queueRemaining: n }),
  setEmbeddedCount: (n) => set({ embeddedCount: n }),
}))

// 簡易非 crypto hash(只是為了判斷 md 有沒有變,不要拿來防碰撞)
function hashStr(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return h.toString(36)
}

// Card 物件是 immutable(updateMd 會換新物件),hash 一次記在 WeakMap,
// pickNext / refreshQueueCount 的全卡掃描就從「每張都重 hash 整段 md」
// 變成 WeakMap 查表。10k 卡時原本每輪掃描要 hash ~10MB 文字
const mdHashCache = new WeakMap<Card, string>()
function cardMdHash(card: Card): string {
  let h = mdHashCache.get(card)
  if (h === undefined) {
    h = hashStr(card.md)
    mdHashCache.set(card, h)
  }
  return h
}

// in-memory cache,啟動時從 Dexie 載
const cache = new Map<string, EmbeddingRow>()

export async function loadEmbeddingCache(): Promise<void> {
  const adapter = await getStorageAdapter()
  const rows = await adapter.loadEmbeddings()
  for (const r of rows) cache.set(r.cardId, r)
  useSemanticStatus.getState().setEmbeddedCount(cache.size)
}

// 第一次呼叫才動態 import + 載模型,實現 lazy load
type Embedder = (input: string, opts: { pooling: 'mean'; normalize: true }) => Promise<{ data: Float32Array }>

let embedderPromise: Promise<Embedder> | null = null

export function ensureEmbedder(): Promise<Embedder> {
  if (embedderPromise) return embedderPromise
  const status = useSemanticStatus.getState()
  status.setModelLoading(true)
  status.setModelError(null)
  embedderPromise = (async () => {
    try {
      const mod = await import('@huggingface/transformers')
      // progress_callback:首次下載 ~110MB 模型時回報每個檔的進度,聚合成總百分比。
      // 第二次以後檔案命中瀏覽器快取,不會觸發 'progress' 事件 → pct 維持 null(不顯示)。
      const fileTotals = new Map<string, { loaded: number; total: number }>()
      const onProgress = (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status !== 'progress' || !e.file || !e.total) return
        fileTotals.set(e.file, { loaded: e.loaded ?? 0, total: e.total })
        let loaded = 0
        let total = 0
        for (const f of fileTotals.values()) {
          loaded += f.loaded
          total += f.total
        }
        if (total > 0) status.setModelDownloadPct(Math.min(99, Math.round((loaded / total) * 100)))
      }
      // pipeline('feature-extraction', model) 回傳一個函式,接受 text → tensor
      const pipe = (await mod.pipeline('feature-extraction', MODEL_ID, {
        progress_callback: onProgress,
      })) as unknown as Embedder
      status.setModelLoading(false)
      status.setModelDownloadPct(null)
      status.setModelReady(true)
      return pipe
    } catch (err) {
      status.setModelLoading(false)
      status.setModelDownloadPct(null)
      status.setModelError(String(err))
      embedderPromise = null
      throw err
    }
  })()
  return embedderPromise
}

// 內積(對已 normalize 的向量等於 cosine 相似度)
function dot(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length)
  let s = 0
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

async function embedText(prefixed: string): Promise<Float32Array> {
  const pipe = await ensureEmbedder()
  const out = await pipe(prefixed, { pooling: 'mean', normalize: true })
  return new Float32Array(out.data)
}

async function embedAndStore(card: Card): Promise<void> {
  const text = `passage: ${card.md.slice(0, 2000)}` // 太長截斷,模型有 max length
  const vec = await embedText(text)
  const row: EmbeddingRow = {
    cardId: card.id,
    vec,
    mdHash: cardMdHash(card),
    generatedAt: Date.now(),
  }
  cache.set(card.id, row)
  const adapter = await getStorageAdapter()
  await adapter.saveEmbeddings([row], [])
}

// 找下一張需要(重新)embed 的卡:沒有 cache 或 mdHash 對不上
function pickNext(): Card | null {
  const cards = useCardStore.getState().cards
  for (const card of cards.values()) {
    const cached = cache.get(card.id)
    if (!cached || cached.mdHash !== cardMdHash(card)) return card
  }
  return null
}

function refreshQueueCount(): void {
  const cards = useCardStore.getState().cards
  let pending = 0
  cards.forEach((c) => {
    const cached = cache.get(c.id)
    if (!cached || cached.mdHash !== cardMdHash(c)) pending++
  })
  useSemanticStatus.getState().setQueueRemaining(pending)
}

let processing = false

// 佇列清空時迴圈停在這個 promise 上,cards 變動才喚醒。
// 之前是 1.5s 輪詢:佇列空了以後每 1.5s 還是全卡掃一輪(含 hash),永遠不停
let wakeLoop: (() => void) | null = null
function waitForCardsChange(): Promise<void> {
  return new Promise((resolve) => {
    wakeLoop = resolve
  })
}
function wakeIfWaiting(): void {
  if (!wakeLoop) return
  const w = wakeLoop
  wakeLoop = null
  w()
}

// 啟動背景 embedding(冪等,呼叫多次只跑一次)
// 第一次呼叫會觸發模型載入(若還沒載)
export function startBackgroundEmbedding(): void {
  if (processing) return
  processing = true
  void (async () => {
    try {
      await ensureEmbedder()
    } catch {
      processing = false
      return
    }
    while (processing) {
      const card = pickNext()
      if (!card) {
        // 佇列清空:歸零後睡到 cards 真的變動,不做週期輪詢
        useSemanticStatus.getState().setQueueRemaining(0)
        await waitForCardsChange()
        continue
      }
      try {
        await embedAndStore(card)
      } catch (err) {
        console.error('[semantic] embed 失敗', card.id, err)
      }
      useSemanticStatus.getState().setEmbeddedCount(cache.size)
      refreshQueueCount()
      // yield 給主執行緒,避免阻塞 UI
      await new Promise((r) => setTimeout(r, 0))
    }
  })()
}

export function stopBackgroundEmbedding(): void {
  processing = false
  wakeIfWaiting() // 讓睡著的迴圈醒來檢查 processing 並退出
}

// 監聽卡片變動:刪卡同步刪 embedding + 喚醒睡著的背景迴圈。
// cards ref 沒變(例如拖卡只動 placements)直接 return —
// 沒這層守衛時拖卡每幀都會做一次 O(cache) 掃描
let lastCards: Map<string, Card> | null = null
useCardStore.subscribe((state) => {
  if (state.cards === lastCards) return
  lastCards = state.cards
  const toDelete: string[] = []
  cache.forEach((_, id) => {
    if (!state.cards.has(id)) toDelete.push(id)
  })
  if (toDelete.length > 0) {
    for (const id of toDelete) cache.delete(id)
    void getStorageAdapter().then((a) => a.saveEmbeddings([], toDelete))
    useSemanticStatus.getState().setEmbeddedCount(cache.size)
  }
  wakeIfWaiting()
})

export type SemanticHit = { id: string; score: number }

// 語意搜尋:拿 query 向量跟 cache 內所有 embedding 算內積,取 top K
// 5000 張 × 384 維 × dot ≈ 5-10ms,可接受
export async function searchSemantic(query: string, limit = 10): Promise<SemanticHit[]> {
  const q = query.trim()
  if (!q) return []
  if (cache.size === 0) return []
  const queryVec = await embedText(`query: ${q}`)
  const hits: SemanticHit[] = []
  cache.forEach((row, id) => {
    hits.push({ id, score: dot(queryVec, row.vec) })
  })
  hits.sort((a, b) => b.score - a.score)
  return hits.slice(0, limit)
}
