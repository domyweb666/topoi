import { create } from 'zustand'
import { VoiceRecorder } from './recorder'
import { transcribe, polish } from './transcribe'
import { getVoiceSettings } from './voiceSettings'
import { appToast } from '../app/dialogStore'
import { createCardWithMd } from '../card/createCard'
import { visibleCenterWorld } from '../app/canvasNav'
import { insertIntoActiveEditor, activeEditorCardId } from '../store/editingStore'
import { useCardStore } from '../store/cardStore'
import { writeAndSyncWikilinks } from '../card/editor/wikilinkSync'
import { appendToNotes } from './appendToNotes'

// 語音輸入的流程控制(2026-10-31 多米)
//
// 落點由「從哪裡按下錄音」決定(多米第二輪:麥克風要放在卡片工具列上):
//  - 卡片工具列的麥克風 → cardId 是那張卡
//      · 那張卡正在編輯 → 插在游標處(講原文、講筆記都行)
//      · 沒在編輯      → 接在那張卡的筆記區最後一行(不掉進原文區)
//  - Ctrl+Shift+M      → 有卡在編輯就是那張,否則 null = 轉完開一張新卡
// 錄音中整個 app 只會有一份(module 變數的 recorder),不做多軌。

export type VoicePhase = 'idle' | 'recording' | 'transcribing' | 'polishing'

type VoiceState = {
  phase: VoicePhase
  // null = 轉完開新卡
  cardId: string | null
  elapsedMs: number
  level: number
  start: (cardId: string | null) => Promise<void>
  stopAndTranscribe: () => Promise<void>
  cancel: () => void
  tick: (elapsedMs: number, level: number) => void
}

let recorder: VoiceRecorder | null = null
let abort: AbortController | null = null

export const useVoiceStore = create<VoiceState>((set, get) => ({
  phase: 'idle',
  cardId: null,
  elapsedMs: 0,
  level: 0,

  start: async (cardId) => {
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
    set({ phase: 'recording', cardId, elapsedMs: 0, level: 0 })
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
      deliver(text, get().cardId)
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

function deliver(text: string, cardId: string | null): void {
  if (cardId === null) {
    // 開新卡:標題留空(游標會落在標題行),講出來的內容放在底下
    const c = visibleCenterWorld()
    createCardWithMd(c.x, c.y, `# 
${text}`)
    return
  }
  // 那張卡正在編輯:交給編輯器插在游標處(直接改 store 會被編輯器的下一次 flush 蓋掉)
  if (activeEditorCardId() === cardId) {
    insertIntoActiveEditor(text)
    return
  }
  // 沒在編輯:直接改 markdown,接在筆記區最後
  const card = useCardStore.getState().cards.get(cardId)
  if (!card) {
    appToast('那張卡已經不在了,轉好的文字沒地方放', 'error')
    return
  }
  writeAndSyncWikilinks(cardId, appendToNotes(card.md, text))
  appToast('已經加進卡片的筆記區', 'info')
}

// Ctrl+Shift+M 用:有卡在編輯就插進那張,否則開新卡
export function voiceCardNow(): string | null {
  return activeEditorCardId()
}
