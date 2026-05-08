import { useCallback, useRef } from 'react'

// 中日韓 IME 守衛(CLAUDE.md §5.4)
// 用 compositionstart / compositionend 包住,組字期間不觸發儲存。
// 重要:Slate 0.124 內建 composition 處理已能正確顯示組字過程,
// 但「該不該寫進 store」的決定權在我們這邊 — 因為儲存會觸發 markdown 轉換、
// 觸發 Dexie 寫入,組字中間態的 onChange 不該觸發這些動作。
//
// 用法:
//   const ime = useImeGuard()
//   <Editable {...ime.handlers} ... />
//   if (ime.isComposing()) return  // 在儲存 effect 裡守
export function useImeGuard() {
  const composingRef = useRef(false)

  const onCompositionStart = useCallback(() => {
    composingRef.current = true
  }, [])

  const onCompositionEnd = useCallback(() => {
    composingRef.current = false
  }, [])

  const isComposing = useCallback(() => composingRef.current, [])

  return {
    isComposing,
    handlers: { onCompositionStart, onCompositionEnd },
  }
}
