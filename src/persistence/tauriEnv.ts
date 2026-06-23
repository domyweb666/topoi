// 共用的 Tauri runtime 偵測。app 本體是 Tauri 桌面版,但匯出 / 備份等功能
// 在純瀏覽器(e2e、`npm run dev`)會降級成下載 / 提示,所以集中一個判斷。
export function isTauri(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
}
