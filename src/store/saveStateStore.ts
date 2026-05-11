import { create } from 'zustand'

// 編輯中卡片的存檔狀態 — 只追蹤「目前正在編輯的那張」,
// 因為同時只會有一張卡在編輯(editingStore 保證),
// 所以不需要 cardId → state 的 Map。
//
// 'dirty':使用者改過、還沒寫進 IndexedDB
// 'saved':剛存完,顯示 1.5 秒後自動回 null
// null   :沒在編輯 / 沒改過 / 「saved」訊息淡出後

export type SaveState = 'dirty' | 'saved' | null

interface State {
  state: SaveState
  setDirty: () => void
  setSaved: () => void
  reset: () => void
}

let savedFadeHandle: number | null = null

export const useSaveStateStore = create<State>((set) => ({
  state: null,
  setDirty: () => {
    if (savedFadeHandle !== null) {
      window.clearTimeout(savedFadeHandle)
      savedFadeHandle = null
    }
    set((s) => (s.state === 'dirty' ? s : { state: 'dirty' }))
  },
  setSaved: () => {
    set({ state: 'saved' })
    if (savedFadeHandle !== null) window.clearTimeout(savedFadeHandle)
    savedFadeHandle = window.setTimeout(() => {
      // 1.5 秒後若仍是 'saved' 就淡掉;期間若使用者又改過(dirty)就不動
      useSaveStateStore.setState((s) => (s.state === 'saved' ? { state: null } : s))
      savedFadeHandle = null
    }, 1500)
  },
  reset: () => {
    if (savedFadeHandle !== null) {
      window.clearTimeout(savedFadeHandle)
      savedFadeHandle = null
    }
    set({ state: null })
  },
}))
