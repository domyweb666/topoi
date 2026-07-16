import { getAiSettings } from './aiSettingsStore'
import { buildUsageLimitError } from './errors'
import { isTauri } from '../persistence/tauriEnv'

// OpenAI 相容 API 橋接層(chat/completions + SSE 串流)。
// 一組實作同時吃 OpenAI / DeepSeek / Groq / OpenRouter / 本地 Ollama —
// 只要 baseUrl + apiKey + model 三個欄位(見 aiSettingsStore)。
//
// 為什麼 Tauri 下要用 plugin-http 的 fetch:webview origin 是 tauri://localhost,
// 對 api.openai.com 之類的端點做瀏覽器 fetch 會被 CORS 擋(對方不回 ACAO header)。
// plugin-http 走 Rust reqwest 發請求,完全繞開 CORS;瀏覽器版才退回 window.fetch。

async function pickFetch(): Promise<typeof fetch> {
  if (isTauri()) {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http')
    return tauriFetch
  }
  return window.fetch.bind(window)
}

function chatUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '') + '/chat/completions'
}

// 從 SSE buffer 消化完整的行,回傳 [新 buffer, 這批的文字增量們]
// OpenAI 相容端點的串流格式:每行 `data: {json}`,結尾 `data: [DONE]`
function drainSseLines(buffer: string): { rest: string; deltas: string[]; done: boolean } {
  const deltas: string[] = []
  let done = false
  const lines = buffer.split('\n')
  const rest = lines.pop() ?? '' // 最後一段可能是不完整的行,留到下一輪
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const payload = trimmed.slice(5).trim()
    if (payload === '[DONE]') {
      done = true
      continue
    }
    try {
      const json = JSON.parse(payload) as {
        choices?: { delta?: { content?: string }; message?: { content?: string } }[]
      }
      const delta = json.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta.length > 0) deltas.push(delta)
    } catch {
      // 不完整或非 JSON 的行直接略過(部分廠商會插 keep-alive 註解行)
    }
  }
  return { rest, deltas, done }
}

// signal(M21):取消 / timeout 由 askAi.ts 的 AbortController 統一驅動;
// plugin-http 的 fetch 一樣支援 AbortSignal(Rust 端會取消 reqwest 請求)
export async function askOpenAi(
  prompt: string,
  onChunk?: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const { openaiBaseUrl, openaiApiKey, openaiModel } = getAiSettings()
  if (!openaiApiKey.trim()) throw new Error('尚未填 API Key(設定 → AI 供應商)')
  if (!openaiModel.trim()) throw new Error('尚未填模型名稱(設定 → AI 供應商)')

  const doFetch = await pickFetch()
  const res = await doFetch(chatUrl(openaiBaseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: openaiModel.trim(),
      messages: [{ role: 'user', content: prompt }],
      stream: true,
    }),
    signal,
  })

  if (!res.ok) {
    // 429 = 額度或速率上限,轉統一的 AiUsageLimitError(UI 顯示友善訊息)
    if (res.status === 429) throw buildUsageLimitError()
    const text = await res.text().catch(() => '')
    throw new Error(`API 回應 ${res.status}:${text.slice(0, 300) || res.statusText}`)
  }

  // 有些端點(或未來設 stream:false 時)直接回完整 JSON;沒 body stream 就整包解析
  if (!res.body) {
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const content = json.choices?.[0]?.message?.content ?? ''
    if (onChunk && content) onChunk(content)
    return content.trim()
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const drained = drainSseLines(buffer)
    buffer = drained.rest
    for (const d of drained.deltas) {
      full += d
      if (onChunk) onChunk(d)
    }
    if (drained.done) break
  }
  // 部分實作在 abort 時讓 stream 靜靜結束而非 reject —— 這裡補判,
  // 免得半截內容被當成完整回答回傳
  if (signal?.aborted) throw new Error('已中止')
  return full.trim()
}

// 設定頁「測試連線」用:發一個最小請求,成功回模型的一小句回覆。
// 自帶 30 秒 timeout(M21),端點掛住時設定頁不會永遠轉圈
export async function testOpenAiConnection(): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30_000)
  try {
    const reply = await askOpenAi('請只回覆兩個字:「成功」', undefined, ctrl.signal)
    return reply || '(連上了,但模型沒回內容)'
  } catch (err) {
    if (ctrl.signal.aborted) throw new Error('連線逾時(30 秒沒有回應)', { cause: err })
    throw err
  } finally {
    clearTimeout(timer)
  }
}
