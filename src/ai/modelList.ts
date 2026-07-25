import { getAiSettings } from './aiSettingsStore'
import { pickFetch } from './httpFetch'

// OpenAI 相容端點的模型清單偵測(2026-07-26)。
//
// 為什麼要有這支:模型型號半年換一輪,寫死在 code 或提示字裡的型號只會愈放愈舊。
// 唯一能真的「發現」新模型的地方是端點自己的 GET /models —— 打過去拿現行清單,
// 讓使用者從清單挑,不猜、不自動代入。
//
// 不是每家都有這支 API(OpenAI / DeepSeek / Groq / OpenRouter / Ollama 都有,
// 某些自架代理沒有),抓不到就丟錯,UI 靜默退回原本的手填流程。

type RawModel = { id?: unknown; created?: unknown }

function modelsUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '') + '/models'
}

function toEntries(json: unknown): unknown[] {
  // OpenAI 形狀是 { data: [...] };少數端點直接回裸陣列
  if (Array.isArray(json)) return json
  const data = (json as { data?: unknown } | null | undefined)?.data
  return Array.isArray(data) ? data : []
}

function toCreated(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// 解析成模型 id 陣列。有 created 的排新→舊(OpenAI 文件不保證回傳順序),
// 沒有 created 的維持端點原順序並排在後面 —— Array.sort 在現代引擎是穩定的,
// 所以同分項目的相對順序不會被打亂。
export function parseModelList(json: unknown): string[] {
  const items: { id: string; created: number | null }[] = []
  const seen = new Set<string>()

  for (const entry of toEntries(json)) {
    let id = ''
    let created: number | null = null
    if (typeof entry === 'string') {
      id = entry.trim()
    } else if (entry && typeof entry === 'object') {
      const raw = entry as RawModel
      if (typeof raw.id === 'string') id = raw.id.trim()
      created = toCreated(raw.created)
    }
    if (!id || seen.has(id)) continue
    seen.add(id)
    items.push({ id, created })
  }

  items.sort((a, b) => {
    if (a.created === b.created) return 0
    if (a.created === null) return 1
    if (b.created === null) return -1
    return b.created - a.created
  })

  return items.map((m) => m.id)
}

// 自帶 20 秒 timeout:端點掛住時設定頁不會永遠轉圈(同 testOpenAiConnection 的作法)
export async function fetchModelList(): Promise<string[]> {
  const { openaiBaseUrl, openaiApiKey } = getAiSettings()
  if (!openaiBaseUrl.trim()) throw new Error('尚未填 Base URL')

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 20_000)
  try {
    const doFetch = await pickFetch()
    const headers: Record<string, string> = {}
    // 本機 Ollama 之類的端點不需要 key,有填才帶
    const key = openaiApiKey.trim()
    if (key) headers.Authorization = `Bearer ${key}`

    const res = await doFetch(modelsUrl(openaiBaseUrl), {
      method: 'GET',
      headers,
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`端點回應 ${res.status}:${text.slice(0, 200) || res.statusText}`)
    }

    const ids = parseModelList(await res.json())
    if (ids.length === 0) throw new Error('端點沒有回傳任何模型,請手動填型號')
    return ids
  } catch (err) {
    if (ctrl.signal.aborted) throw new Error('抓取逾時(20 秒沒有回應)', { cause: err })
    throw err
  } finally {
    clearTimeout(timer)
  }
}
