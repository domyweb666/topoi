import { create } from 'zustand'

// 語音輸入的設定。跟 AI 供應商設定一樣存 localStorage(同一個理由:
// 不要跟著 cardbox/ 資料夾被同步到雲端硬碟),但分開一支 store ——
// 轉錄用的是 OpenAI 相容端點,跟「問 AI」選哪個供應商是兩件事:
// 多米平常用 claude CLI 問 AI,轉錄還是得走 API key。

export type VoiceSettings = {
  // Whisper 介面的模型名。OpenAI 是 whisper-1;自架 / 其他廠商可能叫別的
  voiceModel: string
  // 指定語言可以明顯提高中文準確度與速度(留空 = 自動偵測)
  voiceLanguage: string
  // 專有名詞表:人名、書名、品牌,轉錄時優先採用這些寫法
  voiceVocabulary: string
  // 轉完是否再讓 AI 潤飾(刪贅字、斷句、補標點)
  voicePolish: boolean
}

const LS_KEY = 'cardbox.voiceSettings'

const DEFAULTS: VoiceSettings = {
  voiceModel: 'whisper-1',
  voiceLanguage: 'zh',
  voiceVocabulary: '',
  voicePolish: true,
}

function load(): VoiceSettings {
  if (typeof window === 'undefined') return DEFAULTS
  try {
    const raw = window.localStorage.getItem(LS_KEY)
    if (!raw) return DEFAULTS
    const p = JSON.parse(raw) as Partial<VoiceSettings>
    return {
      voiceModel: typeof p.voiceModel === 'string' && p.voiceModel.trim() ? p.voiceModel : DEFAULTS.voiceModel,
      voiceLanguage: typeof p.voiceLanguage === 'string' ? p.voiceLanguage : DEFAULTS.voiceLanguage,
      voiceVocabulary: typeof p.voiceVocabulary === 'string' ? p.voiceVocabulary : '',
      voicePolish: typeof p.voicePolish === 'boolean' ? p.voicePolish : true,
    }
  } catch {
    return DEFAULTS
  }
}

type VoiceSettingsState = VoiceSettings & {
  update: (patch: Partial<VoiceSettings>) => void
}

export const useVoiceSettings = create<VoiceSettingsState>((set, get) => ({
  ...load(),
  update: (patch) => {
    set(patch)
    const { voiceModel, voiceLanguage, voiceVocabulary, voicePolish } = get()
    try {
      window.localStorage.setItem(
        LS_KEY,
        JSON.stringify({ voiceModel, voiceLanguage, voiceVocabulary, voicePolish }),
      )
    } catch {
      // localStorage 滿 / 被禁用:設定只活在本次 session
    }
  },
}))

export function getVoiceSettings(): VoiceSettings {
  const { voiceModel, voiceLanguage, voiceVocabulary, voicePolish } = useVoiceSettings.getState()
  return { voiceModel, voiceLanguage, voiceVocabulary, voicePolish }
}
