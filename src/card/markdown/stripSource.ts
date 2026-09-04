// 把卡片 md 裡的「原文區」剝掉,只留自己寫的筆記。
//
// 2026-08-26 多米需求:合併複製多張卡貼進 Word 時,要的是上半部的子彈筆記,
// 不是下半部收在 toggle 裡的原文(那是給自己回頭查的,不是成稿的一部分)。
//
// 判準:toggle(<details>…</details>)整塊都算原文區,不管當下是展開還是收合 ——
// 「收在 toggle 裡」在這個專案的用法就等於「這是參考資料,不是我的話」。
// 順便拿掉只有分隔線的行:原文區沒了,那條界線也就沒有意義。
//
// 已知取捨:code fence 內的內容原樣保留(裡面的 --- 不會被當分隔線),
// 但 fence 外落單的 --- 一律當分隔線剝掉。

// 屬性一律吃進來:原文區是 `<details open data-topoi="source">`
const DETAILS_OPEN_RE = /^\s*<details\b([^>]*)>\s*$/i
const DETAILS_CLOSE_RE = /^\s*<\/details>\s*$/i
const DIVIDER_RE = /^\s*-{3,}\s*$/
const FENCE_RE = /^\s*```/

export function stripSourceSections(md: string): string {
  const out: string[] = []
  let depth = 0
  let inFence = false
  for (const line of md.split('\n')) {
    if (inFence) {
      if (FENCE_RE.test(line)) inFence = false
      if (depth === 0) out.push(line)
      continue
    }
    if (depth > 0) {
      // 原文區內部:只追蹤巢狀深度,內容整段丟掉
      if (DETAILS_OPEN_RE.test(line)) depth++
      else if (DETAILS_CLOSE_RE.test(line)) depth--
      else if (FENCE_RE.test(line)) inFence = true
      continue
    }
    if (DETAILS_OPEN_RE.test(line)) {
      depth = 1
      continue
    }
    // 落單的 </details>(內容手改壞掉時)一併吃掉,不要漏一行 HTML 標籤進 Word
    if (DETAILS_CLOSE_RE.test(line)) continue
    if (DIVIDER_RE.test(line)) continue
    if (FENCE_RE.test(line)) inFence = true
    out.push(line)
  }
  // 剝掉整塊之後常留下連續空行,收成單一空行
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
