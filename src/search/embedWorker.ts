// 語意搜尋的 embedding Worker(2026-07-02)
//
// 為什麼搬進 Worker:transformers.js 的模型推理原本跑在主執行緒,
// 背景 embedding 期間每算一張卡就咬住主執行緒幾十 ms(它在卡片「之間」
// 會讓路,但「算一張」本身讓不了),打字 / 拖卡會微頓。
// 搬進 Worker 後推理完全不佔主執行緒,結果用 transferable Float32Array
// 傳回(零拷貝)。
//
// 訊息協定(跟 semantic.ts 的 main 端配對):
//   main → worker: { kind: 'init' } 預熱模型
//                  { kind: 'embed', reqId, text } 算一筆(text 已含 passage:/query: 前綴)
//   worker → main: model-progress / model-ready / model-error / result / embed-error

export type WorkerInMsg =
  | { kind: 'init' }
  | { kind: 'embed'; reqId: number; text: string }

export type WorkerOutMsg =
  | { kind: 'model-progress'; pct: number }
  | { kind: 'model-ready' }
  | { kind: 'model-error'; message: string }
  | { kind: 'result'; reqId: number; vec: Float32Array }
  | { kind: 'embed-error'; reqId: number; message: string }

// 模型:Xenova/multilingual-e5-small。多語言、384 維、~110MB(跟舊主執行緒版一致,
// 瀏覽器快取的模型檔在 Worker 裡照樣命中)
const MODEL_ID = 'Xenova/multilingual-e5-small'

type Embedder = (
  input: string,
  opts: { pooling: 'mean'; normalize: true },
) => Promise<{ data: Float32Array }>

let embedderPromise: Promise<Embedder> | null = null

function post(msg: WorkerOutMsg, transfer?: Transferable[]): void {
  ;(self as unknown as { postMessage: (m: WorkerOutMsg, t?: Transferable[]) => void }).postMessage(
    msg,
    transfer,
  )
}

function ensureEmbedder(): Promise<Embedder> {
  if (embedderPromise) return embedderPromise
  embedderPromise = (async () => {
    const mod = await import('@huggingface/transformers')
    // 首次下載模型時聚合各檔進度成總百分比;第二次以後命中快取不會有 progress 事件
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
      if (total > 0) post({ kind: 'model-progress', pct: Math.min(99, Math.round((loaded / total) * 100)) })
    }
    const pipe = (await mod.pipeline('feature-extraction', MODEL_ID, {
      progress_callback: onProgress,
    })) as unknown as Embedder
    post({ kind: 'model-ready' })
    return pipe
  })()
  embedderPromise.catch((err) => {
    embedderPromise = null // 允許重試(對齊舊版行為)
    post({ kind: 'model-error', message: String(err) })
  })
  return embedderPromise
}

self.onmessage = async (ev: MessageEvent<WorkerInMsg>) => {
  const msg = ev.data
  if (msg.kind === 'init') {
    // 預熱:只載模型,成功 / 失敗都靠 ensureEmbedder 內的 post 回報
    void ensureEmbedder().catch(() => {})
    return
  }
  if (msg.kind !== 'embed') return
  try {
    const pipe = await ensureEmbedder()
    const out = await pipe(msg.text, { pooling: 'mean', normalize: true })
    const vec = new Float32Array(out.data)
    post({ kind: 'result', reqId: msg.reqId, vec }, [vec.buffer])
  } catch (err) {
    post({ kind: 'embed-error', reqId: msg.reqId, message: String(err) })
  }
}
