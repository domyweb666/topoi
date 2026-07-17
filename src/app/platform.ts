// 平台偵測。codebase 過去零平台分支(快捷鍵/手勢全是 Windows 假設),
// mac 相容性修正(2026-07-17)需要的分流集中從這裡拿,不要各處自己 sniff。
// navigator.platform 已標記 deprecated 但所有 webview 都還回傳正確值,
// 拿不到再退 userAgent。
export const isMac: boolean =
  typeof navigator !== 'undefined' &&
  /mac/i.test(navigator.platform || navigator.userAgent)
