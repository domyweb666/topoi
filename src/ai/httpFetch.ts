import { isTauri } from '../persistence/tauriEnv'

// 對外部 HTTP 端點發請求時該用哪個 fetch(2026-07-26 由 openaiBridge 抽出共用)。
//
// 為什麼 Tauri 下要用 plugin-http 的 fetch:webview origin 是 tauri://localhost,
// 對 api.openai.com 之類的端點做瀏覽器 fetch 會被 CORS 擋(對方不回 ACAO header)。
// plugin-http 走 Rust reqwest 發請求,完全繞開 CORS;瀏覽器版才退回 window.fetch。

export async function pickFetch(): Promise<typeof fetch> {
  if (isTauri()) {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http')
    return tauriFetch
  }
  return window.fetch.bind(window)
}
