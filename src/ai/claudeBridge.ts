// claude CLI 橋接層 — 透過 Tauri plugin-shell spawn `claude -p <prompt>`,
// 把 stdout 累積成完整回應。web 版下不可用,UI 端用 isAiAvailable() 判斷。
//
// 為什麼用 -p(print mode):非互動,直接吐回應後結束,適合一次性問答
// 為什麼不串流:plugin-shell 的 stdout 是逐行 event,onChunk 可逐行回吐,
// 但最後仍要靠 execute() 等待 exit code 才算完成

import { Command } from '@tauri-apps/plugin-shell'

export function isAiAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
}

// claude 取得不到時的提示語(UI 共用)
export const AI_UNAVAILABLE_HINT = 'AI 功能僅在 Tauri 桌面版提供(需要 claude CLI)'

export async function askClaude(
  prompt: string,
  onChunk?: (s: string) => void,
): Promise<string> {
  if (!isAiAvailable()) {
    throw new Error(AI_UNAVAILABLE_HINT)
  }
  // capabilities 限定 name='claude',cmd='claude',args 任意
  const cmd = Command.create('claude', ['-p', prompt])
  let acc = ''
  if (onChunk) {
    cmd.stdout.on('data', (line: string) => {
      acc += line
      onChunk(line)
    })
  }
  const child = await cmd.execute()
  if (child.code !== 0) {
    throw new Error(child.stderr?.trim() || `claude 結束碼 ${child.code}`)
  }
  // 若有 onChunk,acc 已累積;沒有的話走 child.stdout
  return (acc || child.stdout).trim()
}
