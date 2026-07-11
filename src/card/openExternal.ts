// M24:markdown 的 [text](url) 可以帶任意 scheme,javascript:/data: 留在 <a href>
// 是 XSS 素材。render 端(MarkdownView / renderElement)共用這個 allowlist:
// 只放行 http/https/mailto,其餘不設 href、點擊不開。
// 為什麼不在 parser 過濾:parser 丟棄 link node 會改寫使用者原文,
// md→Slate→md round-trip 必須零風險;render 端擋掉即可徹底移除 href 注入面。
export function isSafeUrl(url: string): boolean {
  return /^(?:https?:|mailto:)/i.test(url.trim())
}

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
