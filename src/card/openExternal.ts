// 開外部 URL:Tauri 桌面版走 plugin-shell `open`(系統預設瀏覽器),
// 純瀏覽器 dev 環境走 window.open 新分頁
// 失敗時靜默,不打斷使用者
export async function openExternal(url: string): Promise<void> {
  try {
    const { open } = await import('@tauri-apps/plugin-shell')
    await open(url)
    return
  } catch {
    // 非 Tauri 環境 / plugin 不可用 → fallback
  }
  try {
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch {
    // 連 window.open 也失敗就放棄(視覺上 link 還是 click 過了)
  }
}
