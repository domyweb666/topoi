import { useCardStore } from '../../store/cardStore'
import { extractWikilinkTargets } from '../markdown'
import { replaceWikilinks } from '../../link/linkStore'

// 防抖儲存的核心:寫 md + 同步 wikilink 連結
// wikilink diff 跟 md 一起寫:filter 出指向自己的(應極少數,但避免)+ 不存在的卡
export function writeAndSyncWikilinks(cardId: string, md: string) {
  const current = useCardStore.getState().cards.get(cardId)
  if (current && current.md !== md) {
    useCardStore.getState().updateMd(cardId, md)
  }
  const cards = useCardStore.getState().cards
  const targets = extractWikilinkTargets(md).filter(
    (t) => t !== cardId && cards.has(t),
  )
  replaceWikilinks(cardId, targets)
}
