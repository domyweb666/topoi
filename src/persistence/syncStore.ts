import { create } from 'zustand'

// 同步的畫面狀態。設定頁與詢問視窗只讀這裡,動作都在 syncEngine.ts。

export type SyncPhase =
  | 'off'
  | 'checking'
  | 'empty'
  | 'synced'
  | 'local_changed'
  | 'remote_newer'
  | 'conflict'
  | 'downloading'
  | 'error'

export type RemoteInfo = { id: string; deviceName: string; createdAt: number; cards: number }

export type SyncView = {
  phase: SyncPhase
  folder: string | null
  remote: RemoteInfo | null
  error: string | null
  busy: 'pushing' | 'loading' | 'closing' | null
  // 使用者按過「先不處理」的那份:同一份不再自己跳出來
  dismissedId: string | null
  // 這台還沒跟資料夾裡的任何一份接上過
  firstTime: boolean
  lastPushAt: number | null
  lastLoadAt: number | null
}

export const useSyncStore = create<SyncView>(() => ({
  phase: 'off',
  folder: null,
  remote: null,
  error: null,
  busy: null,
  dismissedId: null,
  firstTime: true,
  lastPushAt: null,
  lastLoadAt: null,
}))

export function dismissSyncPrompt(): void {
  useSyncStore.setState((s) => ({ dismissedId: s.remote?.id ?? null }))
}

// 設定頁的「選要用哪一份」:把按過「先不處理」的視窗叫回來
export function reopenSyncPrompt(): void {
  useSyncStore.setState({ dismissedId: null })
}
