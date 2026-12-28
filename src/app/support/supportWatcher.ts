import { appToast } from '../dialogStore'
import { useUiStore } from '../../store/uiStore'
import { fetchUnread } from './supportApi'
import { currentReadEpoch, loadTickets, openReplies } from './supportActions'
import { UNREAD_THROTTLE_MS } from './supportConfig'
import { existingToken } from './supportIdentity'
import { loadNotified, saveNotified } from './supportLocal'
import { supportState, useSupportStore } from './supportStore'

// 啟動、視窗回到前景時查有沒有新回覆。沒傳過訊息(沒有代碼)就完全不連網。
// 失敗安靜略過:這是順便查的,不值得拿錯誤去打擾寫卡片的人。

let lastCheck = -Infinity

export async function checkUnread(now = Date.now()): Promise<void> {
  if (now - lastCheck < UNREAD_THROTTLE_MS) return
  lastCheck = now
  try {
    const token = await existingToken()
    if (!token) {
      // 沒連網就不算查過:剛傳完第一則馬上切回來也要查得到
      lastCheck = -Infinity
      return
    }
    const epoch = currentReadEpoch()
    const { conversations } = await fetchUnread(token)
    if (epoch !== currentReadEpoch()) return

    const open = useUiStore.getState().settingsTab === 'support' ? supportState().view : null
    const unread: Record<string, number> = {}
    for (const c of conversations) unread[c.conversation_id] = c.conversation_id === open ? 0 : c.unread
    useSupportStore.setState({ unread })

    // 比上次提示過的還多才算新的一批
    const notified = loadNotified()
    const fresh = Object.keys(unread).filter((id) => unread[id] > (notified[id] ?? 0))
    saveNotified(unread)
    if (fresh.length === 0) return
    if (open === 'list') return void loadTickets()
    const waiting = Object.keys(unread).filter((id) => unread[id] > 0)
    appToast('多米回覆了你的回報', 'info', {
      action: { label: '看回覆', onClick: () => openReplies(waiting) },
      // 常在剛開 app 時跳出來,留久一點才看得到
      durationMs: 10_000,
    })
  } catch {
    // 下次回到前景再查
  }
}

export function installSupportWatcher(): () => void {
  const onFront = () => {
    if (!document.hidden) void checkUnread()
  }
  void checkUnread()
  window.addEventListener('focus', onFront)
  document.addEventListener('visibilitychange', onFront)
  return () => {
    window.removeEventListener('focus', onFront)
    document.removeEventListener('visibilitychange', onFront)
  }
}

// 測試用
export function resetWatcher(): void {
  lastCheck = -Infinity
}
