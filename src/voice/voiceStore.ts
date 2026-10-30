import { create } from 'zustand'
import { VoiceRecorder } from './recorder'
import { transcribe, polish } from './transcribe'
import { getVoiceSettings } from './voiceSettings'
import { appToast } from '../app/dialogStore'
import { createCardWithMd } from '../card/createCard'
import { visibleCenterWorld } from '../app/canvasNav'
import { insertIntoActiveEditor, hasActiveEditor } from '../store/editingStore'

// 語音輸入的流程控制(2026-10-31 多米)
//
// 兩個落點:
//  - 'card'  :轉完開一張新卡,文字放進內文,標題留空等使用者自己下
//  - 'caret' :轉完插在正在編輯那張卡的游標處(講原文、講筆記都行)
// 錄音中整個 app 只會有一份(module 變數的 recorder),不做多軌。

export type VoiceTarget = 'card' | 'caret'
export type VoicePhase = 'idle' | 'recording' | 'transcribing' | 'polishing'

type VoiceState = {
  phase: VoicePhase
  target: VoiceTarget
  elapsedMs: number
  level: number
  start: (target: VoiceTarget) => Promise<void>
  stopAndTranscribe: () => Promise<void>
  cancel: () => void
  tick: (elapsedMs: number, level: number) => void
}

let recorder: VoiceRecorder | null = null
let abort: AbortController | null = null

export const useVoiceStore = create<VoiceState>((set, get) => ({
  phase: 'idle',
  target: 'card',
  elapsedMs: 0,
  level: 0,

  start: async (target) => {
    if (get().phase !== 'idle') return
    const r = new VoiceRecorder()
    try {
      await r.start()
    } catch (err) {
      // 這裡最常見的是使用者按了拒絕,或桌面版還沒拿到系統麥克風權限
      const name = err instanceof Error ? err.name : ''
      appToast(
        name === 'NotAllowedError'
          ? '沒有麥克風權限:到系統設定把藕記的麥克風打開,再試一次'
          : `開不了麥克風:${err instanceof Error ? err.message : String(err)}`,
        'error',
      )
      return
    }
    recorder = r
    set({ phase: 'recording', target, elapsedMs: 0, level: 0 })
  },

  stopAndTranscribe: async () => {
    const r = recorder
    if (!r || get().phase !== 'recording') return
    set({ phase: 'transcribing' })
    abort = new AbortController()
    try {
      const rec = await r.stop()
      recorder = null
      if (rec.durationMs < 600) {
        appToast('錄太短了,沒收到東西', 'error')
        set({ phase: 'idle' })
        return
      }
      const raw = await transcribe(rec.blob, rec.mimeType, abort.signal)
      let text = raw
      if (getVoiceSettings().voicePolish) {
        set({ phase: 'polishing' })
        text = await polish(raw, abort.signal)
      }
      deliver(text, get().target)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      appToast(abort?.signal.aborted ? '已取消' : msg, 'error')
    } finally {
      abort = null
      set({ phase: 'idle', elapsedMs: 0, level: 0 })
    }
  },

  cancel: () => {
    recorder?.cancel()
    recorder = null
    abort?.abort()
    set({ phase: 'idle', elapsedMs: 0, level: 0 })
  },

  tick: (elapsedMs, level) => set({ elapsedMs, level }),
}))

// HUD 每 100ms 問一次目前的秒數與音量。讀 recorder 而不是讓 recorder 推進來,
// 是為了不在沒人看 HUD 的時候白跑計時器
export function sampleRecorder(): { elapsedMs: number; level: number } | null {
  if (!recorder) return null
  return { elapsedMs: recorder.elapsedMs(), level: recorder.level() }
}

function deliver(text: string, target: VoiceTarget): void {
  if (target === 'caret' && hasActiveEditor()) {
    insertIntoActiveEditor(text)
    return
  }
  // 開新卡:標題留空(游標會落在標題行),講出來的內容放在底下
  const c = visibleCenterWorld()
  createCardWithMd(c.x, c.y, `# \n${text}`)
}

// 工具列按鈕用:現在能不能按、按下去會發生什麼
export function voiceTargetNow(): VoiceTarget {
  return hasActiveEditor() ? 'caret' : 'card'
}
