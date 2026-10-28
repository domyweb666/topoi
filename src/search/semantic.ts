import { create } from 'zustand'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { getStorageAdapter } from '../persistence/db'
import type { EmbeddingRow } from '../persistence/db'
import type { WorkerInMsg, WorkerOutMsg } from './embedWorker'

// 模型推理跑在 embedWorker.ts(Web Worker),這裡只負責排程與快取。
// e5 慣例:document 前綴 "passage: ",query 前綴 "query: "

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

// ── Worker 橋接 ──
// 第一次需要才 new Worker(Vite 會把 embedWorker 連同 transformers 拆成獨立 chunk,
// 沒用語意搜尋的人一個 byte 都不會載)。模型載入狀態靠 worker 訊息回寫 status store
let worker: Worker | null = null
let modelReadyPromise: Promise<void> | null = null
let modelReadyResolve: (() => void) | null = null
let modelReadyReject: ((e: Error) => void) | null = null

const pendingEmbeds = new Map<
  number,
  { resolve: (v: Float32Array) => void; reject: (e: Error) => void }
>()
let nextReqId = 1

function failAllPending(message: string): void {
  pendingEmbeds.forEach((p) => p.reject(new Error(message)))
  pendingEmbeds.clear()
}

function teardownWorker(message: string): void {
  const status = useSemanticStatus.getState()
  status.setModelLoading(false)
  status.setModelDownloadPct(null)
  status.setModelError(message)
  failAllPending(message)
  modelReadyReject?.(new Error(message))
  modelReadyPromise = null
  modelReadyResolve = null
  modelReadyReject = null
  worker?.terminate()
  worker = null // 下次呼叫重建 worker = 允許重試(對齊舊版 embedderPromise=null)
}

function ensureWorker(): Worker {
  if (worker) return worker
  const status = useSemanticStatus.getState()
  status.setModelLoading(true)
  status.setModelError(null)
  modelReadyPromise = new Promise<void>((resolve, reject) => {
    modelReadyResolve = resolve
    modelReadyReject = reject
  })
  // 先掛一個空 catch:模型載入失敗時 teardownWorker 會 reject 這個 promise,
  // 而 embedText 呼叫端不一定有人在 await 它,沒這行會冒 unhandled rejection
  modelReadyPromise.catch(() => {})
  const w = new Worker(new URL('./embedWorker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (ev: MessageEvent<WorkerOutMsg>) => {
    const msg = ev.data
    const s = useSemanticStatus.getState()
    switch (msg.kind) {
      case 'model-progress':
        s.setModelDownloadPct(msg.pct)
        break
      case 'model-ready':
        s.setModelLoading(false)
        s.setModelDownloadPct(null)
        s.setModelReady(true)
        modelReadyResolve?.()
        break
      case 'model-error':
        teardownWorker(msg.message)
        break
      case 'result': {
        const p = pendingEmbeds.get(msg.reqId)
        if (p) {
          pendingEmbeds.delete(msg.reqId)
          p.resolve(msg.vec)
        }
        break
      }
      case 'embed-error': {
        const p = pendingEmbeds.get(msg.reqId)
        if (p) {
          pendingEmbeds.delete(msg.reqId)
          p.reject(new Error(msg.message))
        }
        break
      }
    }
  }
  // worker 腳本本身掛掉(載入失敗 / 未捕捉例外)
  w.onerror = (e) => {
    teardownWorker(e.message || 'embedding worker 掛掉')
  }
  worker = w
  return w
}

// 等模型就緒(觸發 worker 建立 + 模型載入)。失敗會 reject
function ensureModelReady(): Promise<void> {
  const w = ensureWorker()
  w.postMessage({ kind: 'init' } satisfies WorkerInMsg)
  // ensureWorker 一定會先建好 modelReadyPromise
  return modelReadyPromise ?? Promise.resolve()
}

// 內積(對已 normalize 的向量等於 cosine 相似度)
function dot(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length)
  let s = 0
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

function embedText(prefixed: string): Promise<Float32Array> {
  const w = ensureWorker()
  return new Promise((resolve, reject) => {
    const reqId = nextReqId++
    pendingEmbeds.set(reqId, { resolve, reject })
    w.postMessage({ kind: 'embed', reqId, text: prefixed } satisfies WorkerInMsg)
  })
}

// 批次落盤(audit H10):以前每 embed 完一張就 saveEmbeddings([row]),每張卡觸發一次
// embeddings 整檔重寫,初次 5000 卡的累積寫入量以十 GB 計。改成累積 PERSIST_BATCH 筆
// 或距上次落盤超過 PERSIST_INTERVAL_MS 才寫;佇列清空也補一次。沒落盤就關 app 的
// 部分是可重生快取,下次啟動 mdHash 對不上會自動重算。
const PERSIST_BATCH = 20
const PERSIST_INTERVAL_MS = 5000
let pendingRows: EmbeddingRow[] = []
let lastPersistAt = 0

async function persistPendingRows(): Promise<void> {
  if (pendingRows.length === 0) return
  const cards = useCardStore.getState().cards
  // 落盤前再過濾:批次窗內被刪的卡不寫,免得殭屍 embedding 進磁碟(L12)
  const rows = pendingRows.filter((r) => cards.has(r.cardId))
  pendingRows = []
  lastPersistAt = Date.now()
  if (rows.length === 0) return
  const adapter = await getStorageAdapter()
  await adapter.saveEmbeddings(rows, [])
}

async function embedAndStore(card: Card): Promise<void> {
  const text = `passage: ${card.md.slice(0, 2000)}` // 太長截斷,模型有 max length
  const vec = await embedText(text)
  // L12:embed 這段(可達數百 ms)卡片可能已被刪 — 刪除清理 subscriber 已跑完,
  // 這裡再寫入等於把殭屍 embedding 塞回快取與磁碟
  if (!useCardStore.getState().cards.has(card.id)) return
  const row: EmbeddingRow = {
    cardId: card.id,
    vec,
    mdHash: cardMdHash(card),
    generatedAt: Date.now(),
  }
  cache.set(card.id, row)
  pendingRows.push(row)
  if (pendingRows.length >= PERSIST_BATCH || Date.now() - lastPersistAt >= PERSIST_INTERVAL_MS) {
    await persistPendingRows()
  }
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
      await ensureModelReady()
    } catch {
      processing = false
      return
    }
    lastPersistAt = Date.now() // 開跑才起算,避免第一張卡就觸發「超過間隔」落盤
    while (processing) {
      const card = pickNext()
      if (!card) {
        // 佇列清空:殘批落盤 + 歸零後睡到 cards 真的變動,不做週期輪詢
        await persistPendingRows()
        useSemanticStatus.getState().setQueueRemaining(0)
        await waitForCardsChange()
        continue
      }
      try {
        await embedAndStore(card)
      } catch (err) {
        console.error('[semantic] embed 失敗', card.id, err)
        // 模型層掛掉(不是單卡失敗):再跑下去每張卡都會失敗 + 觸發 worker
        // 重建,變成無限重試。直接停,等使用者再切語意分頁重啟
        if (useSemanticStatus.getState().modelError) {
          processing = false
          break
        }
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
  // 丟掉未落盤的批次:呼叫端(備份還原)接著會動磁碟,這時排寫入會跟還原互踩;
  // 這些 row 是可重生快取,丟了下次啟動會重算
  pendingRows = []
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
  const cards = useCardStore.getState().cards
  cache.forEach((row, id) => {
    // 殭屍 embedding(卡已刪、清理 subscriber 還沒掃到)不佔 top-K 名額(L12)
    if (!cards.has(id)) return
    hits.push({ id, score: dot(queryVec, row.vec) })
  })
  hits.sort((a, b) => b.score - a.score)
  return hits.slice(0, limit)
}

// 語意鄰居:直接拿這張卡已算好的 embedding 跟其他卡比,不必再 embed 一次 query,
// 所以不會觸發模型下載。卡還沒被 embed(索引沒建完或從沒開過語意搜尋)就回空陣列。
// 給放大編輯右側「意思相近」用(2026-10-29)。
export function semanticNeighbors(cardId: string, limit = 5): SemanticHit[] {
  const row = cache.get(cardId)
  if (!row) return []
  const cards = useCardStore.getState().cards
  const hits: SemanticHit[] = []
  cache.forEach((other, id) => {
    if (id === cardId || !cards.has(id)) return
    hits.push({ id, score: dot(row.vec, other.vec) })
  })
  hits.sort((a, b) => b.score - a.score)
  return hits.slice(0, limit)
}
