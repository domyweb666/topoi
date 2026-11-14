import { reverseLink } from './linkContextMenuStore'
import { useLinkStore, type Link } from './linkStore'
import { useLinkSelection } from './linkSelection'
import { useSelectionStore } from '../store/selectionStore'
import { useEditingStore } from '../store/editingStore'
import { pushHistory } from '../history/historyStore'

// 連線的三個動作。右鍵選單(LinkContextMenu)和選到連線時的浮動工具列(LinkSelectionBar)共用,
// 兩個入口做的事要一模一樣(含 history),所以抽出來。

// [[卡片]] 引用生出來的線是從內文算出來的,反轉沒有意義(下次同步又變回來)
export function canReverse(link: Link): boolean {
  return link.type !== 'wikilink'
}

export function removeLinkAction(link: Link): void {
  useLinkStore.getState().removeLink(link.id)
  useLinkSelection.getState().select(null)
  pushHistory({ kind: 'removeLink', link })
}

// 反轉是「刪舊的、加新的」,id 會換;回傳新的那條,呼叫端要保持選取的話自己選回去
export function reverseLinkAction(link: Link): Link {
  const after = reverseLink(link)
  useLinkStore.getState().removeLink(link.id)
  useLinkStore.getState().addLink(after)
  pushHistory({ kind: 'reverseLink', before: link, after })
  return after
}

export function selectLinkEnds(link: Link): void {
  // section 端點不是卡,選不了
  const ids: string[] = []
  if (link.fromKind !== 'section') ids.push(link.fromId)
  if (link.toKind !== 'section') ids.push(link.toId)
  useEditingStore.getState().setEditing(null)
  useLinkSelection.getState().select(null)
  useSelectionStore.getState().set(ids)
}
