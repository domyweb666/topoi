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

export async function askClaude(
  prompt: string,
  onChunk?: (s: string) => void,
): Promise<string> {
  if (!isAiAvailable()) throw new Error(AI_UNAVAILABLE_HINT)

  const channel = new Channel<AskEvent>()
  let buffer = ''

  // Rust 推 chunk → 累積進 buffer + 即時回吐給 UI;結尾 done/error 由 promise 收尾
  const finished = new Promise<string>((resolve, reject) => {
    channel.onmessage = (event) => {
      switch (event.kind) {
        case 'chunk':
          buffer += event.data
          if (onChunk) onChunk(event.data)
          break
        case 'done':
          resolve(buffer.trim())
          break
        case 'error':
          reject(new Error(event.message))
          break
      }
    }
  })

  // invoke 本身只負責啟動 spawn,完成靠 channel done/error 事件
  // (注意:後端 spawn 失敗會直接 throw,不走 channel)
  await invoke<void>('ask_claude_stream', { prompt, onEvent: channel })

  return await finished
}
