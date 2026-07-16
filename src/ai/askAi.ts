import { askClaude, askCodex, isAiAvailable as isCliAvailable } from './cliBridge'
import { askOpenAi } from './openaiBridge'
import { getAiSettings } from './aiSettingsStore'

// 問 AI 的統一入口 — 依設定分派到 claude CLI、codex CLI 或 OpenAI 相容 API。
// 所有 UI 呼叫端只 import 這裡,不直接碰 cliBridge / openaiBridge,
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
  return 'AI 功能僅在 Tauri 桌面版提供(需要本機 CLI);或到「設定 → AI 供應商」改用自訂 API'
}

export type AskAiOpts = {
  // 呼叫端的取消訊號(AI 面板的停止鈕)。不給也有 inactivity timeout 兜底
  signal?: AbortSignal
}

// M21:端點半掛(SSE 不回不斷線)或 claude CLI 卡登入時,以前 promise 永遠不 settle,
// 整個 AI 面板鎖死。這裡做兩層保險:
// - inactivity 看門狗:超過 INACTIVITY_MS 沒收到任何 chunk 就中止(每個 chunk 重計時;
//   放寬到 180 秒是因為 claude -p 對長 prompt 可能整段生成完才吐第一個字)
// - 外部 AbortSignal:UI 的停止鈕隨時可取消
const INACTIVITY_MS = 180_000

export async function askAi(
  prompt: string,
  onChunk?: (s: string) => void,
  opts?: AskAiOpts,
): Promise<string> {
  const ctrl = new AbortController()
  let timedOut = false
  let watchdog = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, INACTIVITY_MS)
  const onExternalAbort = () => ctrl.abort()
  opts?.signal?.addEventListener('abort', onExternalAbort)
  const wrappedChunk = (s: string) => {
    clearTimeout(watchdog)
    watchdog = setTimeout(() => {
      timedOut = true
      ctrl.abort()
    }, INACTIVITY_MS)
    onChunk?.(s)
  }
  try {
    const s = getAiSettings()
    if (s.provider === 'openai') return await askOpenAi(prompt, wrappedChunk, ctrl.signal)
    if (s.provider === 'codex-cli') return await askCodex(prompt, wrappedChunk, ctrl.signal)
    return await askClaude(prompt, wrappedChunk, ctrl.signal)
  } catch (err) {
    if (ctrl.signal.aborted) {
      // 撞牆時 claude CLI 可能無聲重試(不吐任何字也不退出),最後就是死在這;
      // 訊息把可能原因講清楚,別讓使用者以為 app 壞了
      throw new Error(
        timedOut
          ? `AI 超過 ${INACTIVITY_MS / 1000} 秒沒有任何回應,已中止(可能是額度用盡、CLI 卡在登入,或端點無回應)`
          : '已取消',
        { cause: err },
      )
    }
    throw err
  } finally {
    clearTimeout(watchdog)
    opts?.signal?.removeEventListener('abort', onExternalAbort)
  }
}
