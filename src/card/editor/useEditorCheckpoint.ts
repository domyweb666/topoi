import { useCallback, useEffect, useRef } from 'react'
import type { Descendant } from 'slate'
import {
  registerActiveEditorFlush,
  unregisterActiveEditorFlush,
} from '../../store/editingStore'
import { useSaveStateStore } from '../../store/saveStateStore'
import { slateToMd } from '../markdown'
import type { useImeGuard } from '../ime'
import { writeAndSyncWikilinks } from './wikilinkSync'

// CardEditor 的儲存策略(2026-07-11 從 CardEditor.tsx 抽出,§2.1 400 行上限):
// 不在 onChange 每次跑 serialize / Zustand 寫入;
// 改成「離開編輯 / 5 秒安全 checkpoint」才 flush。
// IME 組字中的 checkpoint 跳過,等 compositionend 後下一輪 interval 再存。

// 5 秒安全 checkpoint;blur / Esc / Ctrl+Enter / unmount 都會立即 flush
const CHECKPOINT_INTERVAL_MS = 5000

type ImeGuard = ReturnType<typeof useImeGuard>

export function useEditorCheckpoint(
  cardId: string,
  valueRef: { readonly current: Descendant[] },
  ime: ImeGuard,
) {
  // dirty 旗標:onChange 設 true,save 後設 false;checkpoint 只在 dirty 時才寫
  const dirtyRef = useRef(false)

  // M30 e2e 揪出的 bug:useImeGuard() 每次 render 回傳新「物件」(成員本身
  // 是穩定的 useCallback),整個 ime 物件放進 useCallback deps 會讓 flushIfDirty
  // 每 render 換新 → 底下 useEffect 每 render 重跑 cleanup(flushOnUnmount +
  // reset)。症狀:每個 keystroke 都全量 serialize 寫 store(5 秒 checkpoint
  // 設計全失效)、SaveIndicator 永遠不亮、IME 組字中也被未守衛的
  // flushOnUnmount 寫進 store。改抓穩定的 isComposing 函式本身當 dep。
  const { isComposing } = ime

  const markDirty = useCallback(() => {
    if (!dirtyRef.current) {
      dirtyRef.current = true
      useSaveStateStore.getState().setDirty()
    }
  }, [])

  const saveMd = useCallback(
    (md: string) => writeAndSyncWikilinks(cardId, md),
    [cardId],
  )

  const flushIfDirty = useCallback(() => {
    if (!dirtyRef.current) return
    if (isComposing()) return
    saveMd(slateToMd(valueRef.current))
    dirtyRef.current = false
    useSaveStateStore.getState().setSaved()
  }, [isComposing, saveMd, valueRef])

  // unmount(退編輯)的最終 flush。M14:這裡刻意「不」守 IME 組字狀態 ——
  // unmount 後 Slate value 就地蒸發,再也沒有下一次 flush,組字中放棄等於
  // 最多 5 秒輸入整段遺失。此刻 valueRef 是使用者看得到的最後畫面,
  // 存組字中間態頂多多存半個詞,遠好於整段丟失。
  // IME 守衛(ime.ts)本身不動:它擋的是「還會有下一次 flush」的 interval checkpoint。
  const flushOnUnmount = useCallback(() => {
    if (!dirtyRef.current) return
    saveMd(slateToMd(valueRef.current))
    dirtyRef.current = false
  }, [saveMd, valueRef])

  useEffect(() => {
    const handle = window.setInterval(flushIfDirty, CHECKPOINT_INTERVAL_MS)
    // 關窗 flush(H5):closeGuard 靠這個把還沒過 checkpoint 的 Slate 內容逼進 store
    registerActiveEditorFlush(flushIfDirty)
    return () => {
      unregisterActiveEditorFlush(flushIfDirty)
      window.clearInterval(handle)
      flushOnUnmount()
      useSaveStateStore.getState().reset()
    }
  }, [flushIfDirty, flushOnUnmount])

  return { markDirty, flushIfDirty }
}
