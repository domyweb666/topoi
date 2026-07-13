// claude CLI 橋接層 — 透過 Tauri Channel 串流接收 claude stdout chunk,
// Rust 端 (`ask_claude_stream`) 邊讀邊推,UI 可逐字顯示。
//
// 為什麼自己 spawn:Windows 上 claude 是 .cmd 批次包,plugin-shell 直接呼叫
// 含換行的 args 會踩 CVE-2024-27980 限制 → "batch file arguments are invalid"。
// prompt 走 stdin、Rust 接 child.stdout 切 chunk → 完全避開 args 限制 + 拿到串流。

import { Channel, invoke } from '@tauri-apps/api/core'

export function isAiAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
}

export const AI_UNAVAILABLE_HINT = 'AI 功能僅在 Tauri 桌面版提供(需要 claude CLI)'

type AskEvent =
  | { kind: 'chunk'; data: string }
  | { kind: 'done'; exitCode: number | null }
  | { kind: 'error'; message: string }

// signal(M21):abort 時叫 Rust 的 cancel_ask_claude 用 reqId 殺掉 claude 子行程,
// 並立刻 reject 讓 UI 解鎖(就算 kill 失敗,孤兒行程跑完的結果也無人接收)。
export async function askClaude(
  prompt: string,
  onChunk?: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAiAvailable()) throw new Error(AI_UNAVAILABLE_HINT)

  const reqId = crypto.randomUUID()
  const channel = new Channel<AskEvent>()
  let buffer = ''

  // Rust 推 chunk → 累積進 buffer + 即時回吐給 UI;結尾 done/error 由 promise 收尾。
  // resolve/reject 冪等:取消先 reject 後,遲到的 done/error 事件無效果
  let resolveFinished!: (s: string) => void
  let rejectFinished!: (e: Error) => void
  const finished = new Promise<string>((resolve, reject) => {
    resolveFinished = resolve
    rejectFinished = reject
  })
  // finished 可能在被 await 前就 reject(取消 / spawn 失敗),先掛空 catch
  // 壓住 unhandled rejection;實際錯誤仍由結尾的 await 丟給呼叫端
  finished.catch(() => {})
  channel.onmessage = (event) => {
    switch (event.kind) {
      case 'chunk':
        buffer += event.data
        if (onChunk) onChunk(event.data)
        break
      case 'done':
        resolveFinished(buffer.trim())
        break
      case 'error':
        rejectFinished(new Error(event.message))
        break
    }
  }

  const onAbort = () => {
    void invoke('cancel_ask_claude', { reqId }).catch(() => {})
    rejectFinished(new Error('已取消'))
  }
  signal?.addEventListener('abort', onAbort)

  try {
    // ask_claude_stream 的 promise 到 claude 行程結束才 resolve;spawn 失敗會 reject。
    // 不 await 它(取消時它還掛著),失敗導進 finished 單一收尾點。
    // Rust 端是 async command(2026-07-11):生成中 cancel_ask_claude 不會被排隊卡住
    invoke<void>('ask_claude_stream', { prompt, reqId, onEvent: channel }).catch((err) => {
      rejectFinished(err instanceof Error ? err : new Error(String(err)))
    })
    return await finished
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

// 設定頁「測試連線」用:發一個最小 prompt,成功回 claude 的一小句回覆。
// 自帶 30 秒 timeout,claude 沒裝 / 卡在登入時設定頁不會永遠轉圈。
export async function testClaudeConnection(): Promise<string> {
  if (!isAiAvailable()) throw new Error(AI_UNAVAILABLE_HINT)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30_000)
  try {
    const reply = await askClaude('請只回覆兩個字:「成功」', undefined, ctrl.signal)
    return reply || '(連上了,但沒回內容)'
  } catch (err) {
    if (ctrl.signal.aborted) {
      throw new Error('連線逾時(30 秒沒回應,可能是 claude 沒安裝或卡在登入)', { cause: err })
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}
