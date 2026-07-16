// CLI 訂閱後端橋接層(claude + codex 共用,2026-07-16 由 claudeBridge.ts 泛化)。
// 透過 Tauri Channel 串流接收 CLI stdout chunk,Rust 端(ask_cli_stream)邊讀邊推。
//
// 兩個後端的差異只在「stdout 怎麼解讀」:
// - claude -p:stdout 就是純文字回答,逐 chunk 直接上 UI
// - codex exec --json:stdout 是 JSONL 事件流,要抽 agent_message 的 text
// 差異封裝在 sink,spawn / 取消 / 收尾邏輯全共用。
//
// 為什麼自己 spawn:Windows 上 claude/codex 是 .cmd 批次包,plugin-shell 直接呼叫
// 含換行的 args 會踩 CVE-2024-27980 限制 → "batch file arguments are invalid"。
// prompt 走 stdin、Rust 接 child.stdout 切 chunk → 完全避開 args 限制 + 拿到串流。

import { Channel, invoke } from '@tauri-apps/api/core'
import { detectUsageLimit } from './errors'
import { getAiSettings } from './aiSettingsStore'

export function isAiAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
}

export const AI_UNAVAILABLE_HINT = 'AI 功能僅在 Tauri 桌面版提供(需要本機 CLI)'

type AskEvent =
  | { kind: 'chunk'; data: string }
  | { kind: 'done'; exitCode: number | null }
  | { kind: 'error'; message: string }

// CLI 模式的前導詞:claude 已用 --tools ""(Rust 端)硬關工具、codex 有唯讀 sandbox,
// 這句是行為保險 —— 別解釋執行過程、別把回答包成 agent 報告(借鑑 llm-gateway cli_preamble)
const CLI_PREAMBLE =
  '(系統指示:這是一次純文字問答,不是 agent 任務。不要嘗試使用任何工具或讀寫檔案,不要解釋執行過程,直接輸出回答內容。)\n\n'

// sink:把 raw stdout chunk 轉成「給 UI 的文字」;finish 回累積全文與 CLI 自己回報的錯誤
type CliSink = {
  push: (raw: string) => void
  finish: () => { text: string; errorMessage?: string }
}

function claudeSink(onChunk?: (s: string) => void): CliSink {
  let full = ''
  return {
    push: (raw) => {
      full += raw
      onChunk?.(raw)
    },
    finish: () => ({ text: full.trim() }),
  }
}

// codex exec --json 的單行事件。長文的 agent_message 是「完成時一整筆」,
// 不是逐字 delta —— 所以 codex 模式 UI 上文字會一次出現,屬正常行為
function parseCodexEvent(line: string): { text?: string; error?: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return {} // 非 JSON 的雜訊行(banner 等)直接略過
  }
  if (typeof parsed !== 'object' || parsed === null) return {}
  const ev = parsed as Record<string, unknown>
  if (ev.type === 'item.completed') {
    const item = ev.item
    if (typeof item === 'object' && item !== null) {
      const it = item as Record<string, unknown>
      if (it.type === 'agent_message' && typeof it.text === 'string' && it.text) {
        return { text: it.text }
      }
    }
    return {}
  }
  if (ev.type === 'turn.failed' || ev.type === 'error') {
    const err = ev.error
    if (typeof err === 'object' && err !== null) {
      const msg = (err as Record<string, unknown>).message
      if (typeof msg === 'string' && msg) return { error: msg }
    }
    if (typeof ev.message === 'string' && ev.message) return { error: ev.message }
    return { error: 'codex 回報了錯誤但沒有訊息' }
  }
  return {}
}

function codexSink(onChunk?: (s: string) => void): CliSink {
  let lineBuf = ''
  let full = ''
  let errorMessage: string | undefined
  const handleLine = (line: string) => {
    if (!line.trim()) return
    const { text, error } = parseCodexEvent(line)
    if (text) {
      full += text
      onChunk?.(text)
    }
    if (error) errorMessage = error
  }
  return {
    push: (raw) => {
      lineBuf += raw
      const lines = lineBuf.split('\n')
      lineBuf = lines.pop() ?? '' // 最後一段可能是沒收完的行,留到下一輪
      for (const line of lines) handleLine(line)
    },
    finish: () => {
      if (lineBuf.trim()) handleLine(lineBuf)
      lineBuf = ''
      return { text: full.trim(), errorMessage }
    },
  }
}

// 失敗收尾:先掃撞牆字樣轉統一的 AiUsageLimitError,否則原樣拋
function toCliError(primary: string, extra?: string): Error {
  const combined = [primary, extra].filter(Boolean).join('\n')
  return detectUsageLimit(combined) ?? new Error(primary)
}

// signal(M21):abort 時叫 Rust 的 cancel_ask_cli 用 reqId 殺掉 CLI 子行程樹,
// 並立刻 reject 讓 UI 解鎖(就算 kill 失敗,孤兒行程跑完的結果也無人接收)。
async function askCli(
  provider: 'claude' | 'codex',
  prompt: string,
  onChunk?: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAiAvailable()) throw new Error(AI_UNAVAILABLE_HINT)

  const reqId = crypto.randomUUID()
  const channel = new Channel<AskEvent>()
  const sink = provider === 'codex' ? codexSink(onChunk) : claudeSink(onChunk)
  // codex 的模型由設定頁指定(留空用 CLI 預設);claude 用登入帳號的預設模型
  const model = provider === 'codex' ? getAiSettings().codexModel : ''

  // Rust 推 chunk → sink 累積 + 即時回吐給 UI;結尾 done/error 由 promise 收尾。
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
        sink.push(event.data)
        break
      case 'done': {
        // exit 0 也可能是失敗:codex 的 turn.failed 走 JSONL 事件;
        // claude 撞額度時把 "usage limit reached|<ts>" 印在 stdout(有版本 exit 0)
        const { text, errorMessage } = sink.finish()
        if (errorMessage) {
          rejectFinished(toCliError(errorMessage))
        } else {
          const limit = text.length < 300 ? detectUsageLimit(text) : null
          if (limit) rejectFinished(limit)
          else resolveFinished(text)
        }
        break
      }
      case 'error': {
        // 撞牆訊息可能在 stderr(event.message)也可能已印進 stdout(sink 累積文字),
        // 兩邊一起掃
        const { text, errorMessage } = sink.finish()
        rejectFinished(toCliError(event.message, [errorMessage, text].filter(Boolean).join('\n')))
        break
      }
    }
  }

  const onAbort = () => {
    void invoke('cancel_ask_cli', { reqId }).catch(() => {})
    rejectFinished(new Error('已取消'))
  }
  signal?.addEventListener('abort', onAbort)

  try {
    // ask_cli_stream 的 promise 到 CLI 行程結束才 resolve;spawn 失敗會 reject。
    // 不 await 它(取消時它還掛著),失敗導進 finished 單一收尾點。
    // Rust 端是 async command(2026-07-11):生成中 cancel_ask_cli 不會被排隊卡住
    invoke<void>('ask_cli_stream', {
      provider,
      model: model.trim() || null,
      prompt: CLI_PREAMBLE + prompt,
      reqId,
      onEvent: channel,
    }).catch((err) => {
      rejectFinished(err instanceof Error ? err : new Error(String(err)))
    })
    return await finished
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export function askClaude(
  prompt: string,
  onChunk?: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  return askCli('claude', prompt, onChunk, signal)
}

export function askCodex(
  prompt: string,
  onChunk?: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  return askCli('codex', prompt, onChunk, signal)
}

// 設定頁「測試連線」用:發一個最小 prompt,成功回 CLI 的一小句回覆。
// 自帶 timeout,CLI 沒裝 / 卡在登入時設定頁不會永遠轉圈。
// codex 給 60 秒:exec 冷啟動 + reasoning 比 claude -p 慢
async function testCli(provider: 'claude' | 'codex', timeoutMs: number): Promise<string> {
  if (!isAiAvailable()) throw new Error(AI_UNAVAILABLE_HINT)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const reply = await askCli(provider, '請只回覆兩個字:「成功」', undefined, ctrl.signal)
    return reply || '(連上了,但沒回內容)'
  } catch (err) {
    if (ctrl.signal.aborted) {
      throw new Error(
        `連線逾時(${timeoutMs / 1000} 秒沒回應,可能是 ${provider} 沒安裝或卡在登入)`,
        { cause: err },
      )
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export function testClaudeConnection(): Promise<string> {
  return testCli('claude', 30_000)
}

export function testCodexConnection(): Promise<string> {
  return testCli('codex', 60_000)
}
