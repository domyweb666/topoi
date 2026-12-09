import { useLinkStore, type Link } from './linkStore'
import { pushHistory } from '../history/historyStore'

// 「連起來」按鈕共用的建線入口:卡片資訊側欄的語意鄰居(SimilarSection)、時光機偶遇卡的建議列。
// 跟拖線建立走同一條路(useLinkDraftGlobal):manual 線 + 進 history,Ctrl+Z 收得回來
export function connectCards(fromId: string, toId: string): void {
  const link: Link = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    type: 'manual',
    createdAt: Date.now(),
  }
  useLinkStore.getState().addLink(link)
  pushHistory({ kind: 'addLink', link })
}
