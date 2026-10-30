import { getAiSettings } from '../ai/aiSettingsStore'
import { getVoiceSettings } from './voiceSettings'
import { pickFetch } from '../ai/httpFetch'
import { askAi } from '../ai/askAi'

// 語音轉文字:送 OpenAI 相容端點的 /audio/transcriptions(Whisper 介面)。
//
// 2026-10-31 多米核准走雲端:這條跟「問 AI」同一類 —— 使用者主動按下錄音才送,
// 不是背景自動上傳(CLAUDE.md §1 禁令管的是後者,以及 embedding 一律本地)。
// 為什麼不用 transformers.js 在本機跑 whisper:中文品質與速度都差一截,
// 模型還要先下載幾十到幾百 MB。決策與代價見 DECISIONS.md 同日條目。
//
// 用 pickFetch:桌面版走 plugin-http(Rust 端發請求,繞開 CORS 與 CSP 的
// connect-src),瀏覽器版退回 window.fetch。

function transcriptionUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '') + '/audio/transcriptions'
}

function fileNameFor(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'speech.mp4'
  if (mimeType.includes('ogg')) return 'speech.ogg'
  return 'speech.webm'
}

export async function transcribe(
  blob: Blob,
  mimeType: string,
  signal?: AbortSignal,
): Promise<string> {
  const { openaiBaseUrl, openaiApiKey } = getAiSettings()
  const { voiceModel, voiceLanguage, voiceVocabulary } = getVoiceSettings()
  if (!openaiApiKey.trim()) {
    throw new Error('語音轉文字需要 API Key:到「設定 → AI 供應商」填一組')
  }

  const form = new FormData()
  form.append('file', blob, fileNameFor(mimeType))
  form.append('model', voiceModel)
  if (voiceLanguage) form.append('language', voiceLanguage)
  // 專有名詞表走 prompt:Whisper 會優先採用裡面的寫法(人名、書名、品牌)
  if (voiceVocabulary.trim()) form.append('prompt', voiceVocabulary.trim())

  const doFetch = await pickFetch()
  const res = await doFetch(transcriptionUrl(openaiBaseUrl), {
    method: 'POST',
    // 不要自己加 Content-Type:multipart 的 boundary 要讓 fetch 自己產
    headers: { Authorization: `Bearer ${openaiApiKey.trim()}` },
    body: form,
    signal,
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`轉錄失敗(${res.status}):${body.slice(0, 200)}`)
  }
  const json = (await res.json()) as { text?: string }
  const text = (json.text ?? '').trim()
  if (!text) throw new Error('轉錄回來是空的——可能整段沒收到聲音')
  return text
}

// 潤飾:照 VoiceType 的「最小化干預」原則 —— 只刪贅字、斷句、補標點,
// 不改語氣、不換成公文腔、不加小標題。走使用者已設定的 AI 供應商
// (CLI 的話不另外花 API 錢)。失敗就退回原始逐字稿,不要讓整件事卡住。
const POLISH_PROMPT = [
  '下面是一段口語逐字稿。請只做四件事:',
  '1. 刪掉贅字(呃、那個、然後、就是說)',
  '2. 把過長的句子拆開',
  '3. 補上標點',
  '4. 修正明顯的同音錯字',
  '不要改說話者的語氣,不要換成書面語或公文腔,不要加標題,不要加任何解釋。',
  '俗語、口頭禪、語助詞之外的用詞一律原封不動。只輸出整理後的文字本身。',
  '',
  '逐字稿:',
].join('\n')

export async function polish(raw: string, signal?: AbortSignal): Promise<string> {
  try {
    const out = await askAi(`${POLISH_PROMPT}${raw}`, undefined, { signal })
    const trimmed = out.trim()
    return trimmed.length > 0 ? trimmed : raw
  } catch {
    return raw
  }
}
