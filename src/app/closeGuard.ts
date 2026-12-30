import { getCurrentWindow } from '@tauri-apps/api/window'
import { flushNow } from '../persistence/autosave'
import { flushEmbeddingsNow, flushIndexNow } from '../persistence/fsAdapter'
import { syncBeforeClose } from '../persistence/syncEngine'
import { isTauri } from '../persistence/tauriEnv'
import { flushActiveEditor } from '../store/editingStore'

// 關窗資料保護(H5)。
// 以前關窗只有 beforeunload 裡一句 `void flushNow()`:它是 async,beforeunload 不等它,
// Tauri 關窗直接銷毀 WebView,寫檔 IPC 跟行程終止賽跑;而且編輯中卡片的最新內容
// 還停在 Slate 裡(5 秒 checkpoint 未到),flushNow 只會把「舊的 store 內容」寫進磁碟。
//
// 桌面版:攔 onCloseRequested → preventDefault → 編輯器內容逼進 store →
//         等 flushNow / flushIndexNow 真的寫完 → destroy(destroy 不再觸發
//         close-requested,不會遞迴)。
// 瀏覽器版(dev / e2e):沒有可靠攔截點,beforeunload 維持 best-effort —
//         flushActiveEditor 是同步的(serialize + 寫 store)一定來得及,
//         flushNow 的寫檔則跟頁面卸載賽跑。
export function installCloseGuard(): () => void {
  const onBeforeUnload = () => {
    flushActiveEditor()
    void flushNow()
  }
  window.addEventListener('beforeunload', onBeforeUnload)

  let unlisten: (() => void) | null = null
  let disposed = false
  let closing = false
  if (isTauri()) {
    const win = getCurrentWindow()
    void win
      .onCloseRequested(async (e) => {
        // 連按兩次 X:第二個事件只擋下來,等第一輪 flush 完的 destroy
        if (closing) {
          e.preventDefault()
          return
        }
        closing = true
        e.preventDefault()
        try {
          flushActiveEditor()
          await flushNow()
          // flushNow 蓋不到「別人排的」寫入(如背景 embedding 排的 index /
          // embeddings.json 寫入),一併等完才 destroy
          await flushIndexNow()
          await flushEmbeddingsNow()
          // 有開同步資料夾:卡片都在本機存好了,再寫一份給另一台(有時間上限)
          await syncBeforeClose()
        } catch (err) {
          // flush 失敗也要讓視窗關得掉,不能把使用者鎖在關不掉的 app 裡
          console.error('[closeGuard] 關窗 flush 失敗', err)
        }
        try {
          await win.destroy()
        } catch (err) {
          // destroy 也可能失敗(如 capability 缺 core:window:allow-destroy,2026-07-11
          // 桌面驗收踩過)。此時必須把 closing 重設,否則上面的 early-return 會吞掉
          // 之後所有關窗嘗試,使用者只能殺行程
          closing = false
          console.error('[closeGuard] destroy 失敗,已重設 closing 讓關窗可重試', err)
        }
      })
      .then((fn) => {
        // listen 是 async:effect 若已 cleanup(StrictMode 雙 mount),直接解除
        if (disposed) fn()
        else unlisten = fn
      })
  }

  return () => {
    disposed = true
    window.removeEventListener('beforeunload', onBeforeUnload)
    unlisten?.()
    unlisten = null
  }
}
