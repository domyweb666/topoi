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

// 系統色(Canvas、CanvasText…)算成 rgb 字串。canvas 讀不到 CSS,對比主題下要自己查
export function systemColor(name: string): string {
  const el = document.createElement('span')
  el.style.color = name
  document.body.appendChild(el)
  const c = getComputedStyle(el).color
  el.remove()
  return c
}

// 對比主題的「指紋」:四個系統色串起來。水色 / 沙漠 / 黃昏 / 夜空之間切換時 forced-colors
// 一直是 active、matchMedia 不會通知,只能自己比這串有沒有變(2026-11-02,以前要重開視窗)
function forcedSignature(): string {
  if (!forcedMedia?.matches || typeof document === 'undefined' || !document.body) return ''
  return ['Canvas', 'CanvasText', 'Highlight', 'GrayText'].map(systemColor).join('|')
}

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
  // 對比主題下的系統色指紋;canvasPalette 拿它當快取鑰匙,變了就重建色票
  forcedKey: string
  setPref: (p: ThemePref) => void
}

export const useThemeStore = create<ThemeState>((set) => {
  const pref = readPref()
  return {
    pref,
    resolved: resolve(pref),
    forced: forcedMedia?.matches ?? false,
    forcedKey: '',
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
  const syncForced = () => {
    const forced = forcedMedia?.matches ?? false
    const forcedKey = forcedSignature()
    const s = useThemeStore.getState()
    if (s.forced !== forced || s.forcedKey !== forcedKey) useThemeStore.setState({ forced, forcedKey })
  }
  forcedMedia?.addEventListener('change', syncForced)
  // 換對比主題要去 Windows 設定(或按快捷鍵),回到藕記時視窗會拿回焦點,這時重比一次指紋
  window.addEventListener('focus', syncForced)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncForced()
  })
  syncForced()
}
