import { askClaude, isAiAvailable as isCliAvailable } from './claudeBridge'
import { askOpenAi } from './openaiBridge'
import { getAiSettings } from './aiSettingsStore'

// 問 AI 的統一入口 — 依設定分派到 claude CLI 或 OpenAI 相容 API。
// 所有 UI 呼叫端只 import 這裡,不直接碰 claudeBridge / openaiBridge,
// 之後要加新供應商只動這一層。

export function isAiReady(): boolean {
  const s = getAiSettings()
  if (s.provider === 'openai') {
    return s.openaiApiKey.trim().length > 0 && s.openaiModel.trim().length > 0
  }
  return isCliAvailable()
}

export function aiUnavailableHint(): string {
  const s = getAiSettings()
  if (s.provider === 'openai') {
    return 'AI 尚未設定完成:到「設定 → AI 供應商」填 API Key 與模型名稱'
  }
  return 'AI 功能僅在 Tauri 桌面版提供(需要 claude CLI);或到「設定 → AI 供應商」改用自訂 API'
}

export async function askAi(
  prompt: string,
  onChunk?: (s: string) => void,
): Promise<string> {
  const s = getAiSettings()
  if (s.provider === 'openai') return askOpenAi(prompt, onChunk)
  return askClaude(prompt, onChunk)
}
