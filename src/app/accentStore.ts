import { create } from 'zustand'
import { isTauri } from '../persistence/tauriEnv'
import { useThemeStore } from './themeStore'
import { pickAccent, type AccentVars, type SystemAccent } from './accentColor'

// 介面互動色跟 Windows 系統強調色(2026-11-01 多米):勾選、選取框、焦點框、主要按鈕、
// 選中的分頁與清單。藕荷(--cb-accent*)留給 logo、插畫、卡片裡的東西。
//
// 讀不到(mac、瀏覽器版、使用者選「藕荷」、對比不過關)就不寫任何東西,
// CSS 的 --ap-accent* 預設值本來就等於藕荷。讀得到就寫成 <html> 上的行內變數蓋過去。
// canvas 讀不到 CSS 變數,選取框等四處從這裡的 canvasSelect 取(canvasPalette.ts)。

export type AccentPref = 'system' | 'brand'

const LS_KEY = 'cardbox.accent'
const VARS: Record<keyof AccentVars, string> = {
  accent: '--ap-accent',
  hover: '--ap-accent-hover',
  text: '--ap-accent-text',
  deep: '--ap-accent-deep',
  bg: '--ap-accent-bg',
  bgHover: '--ap-accent-bg-hover',
  on: '--ap-accent-on',
}

function readPref(): AccentPref {
  try {
    // 預設藕荷(2026-11-02 多米實機看完:新卡片鈕要品牌色);想跟系統的人到設定 → 外觀選
    return window.localStorage.getItem(LS_KEY) === 'system' ? 'system' : 'brand'
  } catch {
    return 'brand'
  }
}

type AccentState = {
  pref: AccentPref
  system: SystemAccent | null
  // 現在套上的互動色;null = 用藕荷
  current: AccentVars | null
  setPref: (p: AccentPref) => void
}

export const useAccentStore = create<AccentState>((set) => ({
  pref: readPref(),
  system: null,
  current: null,
  setPref: (p) => {
    try {
      window.localStorage.setItem(LS_KEY, p)
    } catch {
      // localStorage 被禁用:這次 session 有效就好
    }
    set({ pref: p })
    apply()
  },
}))

function apply(): void {
  const { pref, system } = useAccentStore.getState()
  const theme = useThemeStore.getState().resolved
  const next = pref === 'system' && system ? pickAccent(system, theme) : null
  const style = document.documentElement.style
  for (const [k, name] of Object.entries(VARS) as [keyof AccentVars, string][]) {
    if (next) style.setProperty(name, next[k])
    else style.removeProperty(name)
  }
  useAccentStore.setState({ current: next })
}

// canvas 上的選取框、滑過框、選中連線、小地圖視框用的色;null = 用色票裡的藕荷。
// 深色主題用字色那一階(亮),跟 canvasPalette 深色的 accent 取 --cb-accent-text 同一個道理
export function canvasSelectColor(): string | null {
  const cur = useAccentStore.getState().current
  if (!cur) return null
  return useThemeStore.getState().resolved === 'dark' ? cur.text : cur.accent
}

async function refresh(): Promise<void> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const sys = await invoke<SystemAccent | null>('system_accent')
    const prev = useAccentStore.getState().system
    if (JSON.stringify(prev) === JSON.stringify(sys)) return
    useAccentStore.setState({ system: sys })
    apply()
  } catch {
    // 舊版 binary 沒有這個 command、或讀色失敗:維持藕荷
  }
}

// 啟動時呼叫一次。視窗重新拿到焦點再讀一次:使用者去 Windows 設定換了色,回來就換好
export function installAccent(): void {
  useThemeStore.subscribe((s, prev) => {
    if (s.resolved !== prev.resolved) apply()
  })
  if (!isTauri()) return
  void refresh()
  window.addEventListener('focus', () => void refresh())
}
