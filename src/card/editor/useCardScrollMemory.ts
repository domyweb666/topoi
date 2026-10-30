import { useEffect, type RefObject } from 'react'
import { getCardScroll, saveCardScroll } from '../cardScrollMemory'

// 捲動位置記憶(方案 B,第三版「scroll 事件守門員」):
//   問題:Slate autoFocus / selection.scrollIntoView 會在 mount 後不定時把 scrollTop 拉回 0,
//         若 onScroll 把這個 0 寫進 cache → 下次再進編輯就拿到 0 → 永遠跳回最上。
//   解法:
//     1. 守門員 1 秒視窗:任何 scroll 事件若 scrollTop < saved - 50 → 是 Slate 重設,強制回 saved
//     2. 守門期間 onScroll 不寫 cache(避免污染)
//     3. 使用者主動操作(wheel/pointerdown/keydown)→ 立即關閉守門,改成正常記錄
//     4. unmount 時若使用者沒動過 → 維持 saved 不變(不寫 cache)
// split:三格版位下捲的是第二格(contenteditable),不是外框 —— 記它的位置
export function useCardScrollMemory(
  cardId: string,
  wrapperRef: RefObject<HTMLDivElement | null>,
  split = false,
): void {
  useEffect(() => {
    const wrap = wrapperRef.current
    const el = split ? wrap?.querySelector<HTMLElement>('[contenteditable="true"]') : wrap
    if (!el) return
    const saved = getCardScroll(cardId)
    let suppressBack = saved > 0
    let userTookOver = false

    const onUserInput = () => {
      suppressBack = false
      userTookOver = true
    }
    el.addEventListener('wheel', onUserInput, { passive: true, once: true })
    el.addEventListener('pointerdown', onUserInput, { once: true })
    el.addEventListener('keydown', onUserInput, { once: true })

    const onScroll = () => {
      if (suppressBack) {
        // Slate 把我們拉低於 saved 太多 → 反制
        if (saved > 0 && el.scrollTop < saved - 50) {
          el.scrollTop = saved
        }
        return // 守門期間不寫 cache,避免污染
      }
      if (userTookOver) {
        saveCardScroll(cardId, el.scrollTop)
      }
    }
    el.addEventListener('scroll', onScroll, { passive: true })

    // 初次 restore:等 scrollHeight 夠高(內容渲染完整)再設,最多 30 frame ≈ 500ms
    let attempts = 0
    const tryFirstSet = () => {
      if (userTookOver) return
      const cur = el.isConnected ? el : null
      if (!cur) return
      // 修正:要 scrollHeight >= saved + clientHeight 才能 scrollTo(saved),不然 browser 會 clamp
      if (cur.scrollHeight >= saved + cur.clientHeight) {
        cur.scrollTop = saved
        return
      }
      attempts++
      if (attempts < 30) requestAnimationFrame(tryFirstSet)
    }
    if (saved > 0) requestAnimationFrame(tryFirstSet)

    // 1 秒後關閉守門員
    const watchdogTimeout = window.setTimeout(() => {
      suppressBack = false
      // 1 秒到了使用者沒動過 → 確保 cache 維持目前 scrollTop(可能 = saved)
      if (!userTookOver && el.isConnected) {
        saveCardScroll(cardId, el.scrollTop)
      }
    }, 1000)

    return () => {
      window.clearTimeout(watchdogTimeout)
      // 只有使用者真的滾過才更新 cache;沒動過保留原 saved。
      // unmount 時節點已離開 DOM(isConnected = false)→ 跳過存檔:
      // detached node 的 scrollTop 是 0,存下去就把記憶洗掉了
      if (userTookOver && el.isConnected) {
        saveCardScroll(cardId, el.scrollTop)
      }
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', onUserInput)
      el.removeEventListener('pointerdown', onUserInput)
      el.removeEventListener('keydown', onUserInput)
    }
  }, [cardId, wrapperRef, split])
}
