import { create } from 'zustand'

// 預覽快取進度 — HUD 顯示用,使用者看「預覽快取 350/1000」
// 設計:
// - total = 目前 card 總數(由 SnapshotPreloader 在掛載時更新)
// - done = 本 session「已寫進記憶體 cache 的 key 數」(disk 載入 + 新拍 都算)
// - failed = 拍失敗(空白 / 透明)的次數,純資訊用
// - active = preloader 正在跑(用來決定 HUD 顯示/隱藏)
type State = {
  total: number
  done: number
  failed: number
  active: boolean
  setTotal: (n: number) => void
  incDone: () => void
  incFailed: () => void
  setActive: (b: boolean) => void
  reset: () => void
}

export const useSnapshotProgressStore = create<State>((set) => ({
  total: 0,
  done: 0,
  failed: 0,
  active: false,
  setTotal: (n) => set({ total: n }),
  incDone: () => set((s) => ({ done: s.done + 1 })),
  incFailed: () => set((s) => ({ failed: s.failed + 1 })),
  setActive: (b) => set({ active: b }),
  reset: () => set({ total: 0, done: 0, failed: 0, active: false }),
}))
