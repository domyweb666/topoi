import { create } from 'zustand'
import { isTauri } from '../persistence/tauriEnv'

// 深色模式(2026-11-01 多米:跟隨系統為預設,設定頁可手動選淺色 / 深色)。
//
// 實際用哪個主題(resolved)寫在 <html data-theme>,CSS 的深色代號掛在
// :root[data-theme='dark'];canvas 讀不到 CSS 變數,訂這個 store 換自己的色票(canvasPalette.ts)。
// 桌面版順便叫 Tauri 換標題列:跟隨系統時交回系統(null),手動選時跟著選的走,
// 不然內容深、標題列淺(或反過來)。

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const LS_KEY = 'cardbox.theme'

function readPref(): ThemePref {
  try {
    const v = window.localStorage.getItem(LS_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null
// Windows 對比主題(2026-11-01):CSS 由瀏覽器強制換成系統色,canvas 管不到,要自己換色票
const forcedMedia = typeof window !== 'undefined' ? window.matchMedia('(forced-colors: active)') : null

function resolve(pref: ThemePref): ResolvedTheme {
  if (pref !== 'system') return pref
  return media?.matches ? 'dark' : 'light'
}

function apply(pref: ThemePref, resolved: ResolvedTheme): void {
  document.documentElement.dataset.theme = resolved
  if (!isTauri()) return
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(pref === 'system' ? null : pref))
    .catch(() => {
      // 標題列換不了只是外觀小落差,不影響使用
    })
}

type ThemeState = {
  pref: ThemePref
  resolved: ResolvedTheme
  forced: boolean
  setPref: (p: ThemePref) => void
}

export const useThemeStore = create<ThemeState>((set) => {
  const pref = readPref()
  return {
    pref,
    resolved: resolve(pref),
    forced: forcedMedia?.matches ?? false,
    setPref: (p) => {
      try {
        window.localStorage.setItem(LS_KEY, p)
      } catch {
        // localStorage 被禁用:這次 session 有效就好
      }
      const resolved = resolve(p)
      apply(p, resolved)
      set({ pref: p, resolved })
    },
  }
})

// 啟動時在第一次 render 前呼叫,避免先閃一下淺色;之後跟著系統切換
export function installTheme(): void {
  const { pref, resolved } = useThemeStore.getState()
  apply(pref, resolved)
  media?.addEventListener('change', () => {
    const s = useThemeStore.getState()
    if (s.pref !== 'system') return
    const next = resolve('system')
    document.documentElement.dataset.theme = next
    useThemeStore.setState({ resolved: next })
  })
  forcedMedia?.addEventListener('change', () => useThemeStore.setState({ forced: forcedMedia.matches }))
}
