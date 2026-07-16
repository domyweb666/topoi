import { create } from 'zustand'

// 問 AI 的供應商設定(2026-07-02 多米需求:除了 claude CLI,開放自填 API 串其他廠商)
//
// 為什麼存 localStorage 而不是 cardbox/ 資料夾裡的 JSON:
// 資料夾可能被使用者指到 Google Drive 等同步資料夾(見 dataLocation.ts),
// API key 若存在那裡會被同步上雲、跟著備份 zip 到處跑。localStorage 留在本機,
// key 只活在這台電腦。代價是換電腦要重填一次 key,可接受。
//
// 已知取捨(audit 2026-07-11 L15):WebView2 的 localStorage 落地在使用者資料夾的
// EBWebView leveldb,是「明文」— 能讀這台電腦檔案的程式/人就拿得到 key。
// 對單機筆記 app 這是有意識接受的風險(本機同權限程序本來就讀得到絕大多數東西),
// 設定頁已對使用者揭露(AiProviderSettings.tsx)。若要真加密得引 OS 憑證庫
// (keyring / stronghold),屬新依賴,依 CLAUDE.md §7 要先問多米,目前不做。

// codex-cli:本機 codex CLI,吃 ChatGPT 訂閱額度(2026-07-16 多米核准,同 claude CLI 邏輯)
export type AiProvider = 'claude-cli' | 'codex-cli' | 'openai'

export type AiSettings = {
  provider: AiProvider
  // codex 的模型名稱,留空用 CLI 預設(claude 用登入帳號預設,不用填)
  codexModel: string
  // OpenAI 相容 API(OpenAI / DeepSeek / Groq / OpenRouter / 本地 Ollama 都吃這組)
  openaiBaseUrl: string
  openaiApiKey: string
  openaiModel: string
}

const LS_KEY = 'cardbox.aiSettings'

export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1'

const DEFAULTS: AiSettings = {
  provider: 'claude-cli',
  codexModel: '',
  openaiBaseUrl: DEFAULT_OPENAI_BASE_URL,
  openaiApiKey: '',
  openaiModel: '',
}

function narrowProvider(v: unknown): AiProvider {
  return v === 'openai' || v === 'codex-cli' ? v : 'claude-cli'
}

function load(): AiSettings {
  if (typeof window === 'undefined') return DEFAULTS
  try {
    const raw = window.localStorage.getItem(LS_KEY)
    if (!raw) return DEFAULTS
    const parsed = JSON.parse(raw) as Partial<AiSettings>
    return {
      provider: narrowProvider(parsed.provider),
      codexModel: typeof parsed.codexModel === 'string' ? parsed.codexModel : '',
      openaiBaseUrl:
        typeof parsed.openaiBaseUrl === 'string' && parsed.openaiBaseUrl.trim()
          ? parsed.openaiBaseUrl
          : DEFAULT_OPENAI_BASE_URL,
      openaiApiKey: typeof parsed.openaiApiKey === 'string' ? parsed.openaiApiKey : '',
      openaiModel: typeof parsed.openaiModel === 'string' ? parsed.openaiModel : '',
    }
  } catch {
    return DEFAULTS
  }
}

function persist(s: AiSettings): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(s))
  } catch {
    // localStorage 滿 / 被禁用:設定僅活在本次 session,不阻斷功能
  }
}

type AiSettingsState = AiSettings & {
  update: (patch: Partial<AiSettings>) => void
}

export const useAiSettings = create<AiSettingsState>((set, get) => ({
  ...load(),
  update: (patch) => {
    set(patch)
    const { provider, codexModel, openaiBaseUrl, openaiApiKey, openaiModel } = get()
    persist({ provider, codexModel, openaiBaseUrl, openaiApiKey, openaiModel })
  },
}))

// 非 React 環境取當前設定(askAi 分派用)
export function getAiSettings(): AiSettings {
  const { provider, codexModel, openaiBaseUrl, openaiApiKey, openaiModel } =
    useAiSettings.getState()
  return { provider, codexModel, openaiBaseUrl, openaiApiKey, openaiModel }
}
