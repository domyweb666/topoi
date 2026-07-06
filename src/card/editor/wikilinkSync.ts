import { useCardStore } from '../../store/cardStore'
import { extractWikilinkTargets } from '../markdown'
import { replaceWikilinks } from '../../link/linkStore'
import { consumeInlineTags } from '../../tag/tagOps'
import { extractCardTags } from '../tags'

// 防抖儲存的核心:寫 md + 把 inline #tag 搬進 metadata + 同步 wikilink 連結
//
// 2026-07-06:tag 改存卡片 metadata,不再留在內文。存檔時把 md 裡打的 #tag 抽出來
// 併進 metadata.tags、並從 md 剝掉,讓內文乾淨。編輯器是 uncontrolled,只寫 store
// 不動編輯器的值 → 編輯那張卡時你仍看得到剛打的 #tag,退出後預覽才是乾淨版。
export function writeAndSyncWikilinks(cardId: string, md: string) {
  const { md: cleanMd, tags: inline } = consumeInlineTags(md)

  const current = useCardStore.getState().cards.get(cardId)
  if (inline.length > 0 && current) {
    const existing = extractCardTags(current)
    const merged = Array.from(new Set([...existing, ...inline]))
    if (merged.length !== existing.length) {
      useCardStore.getState().setMetadata(cardId, { tags: merged })
    }
  }

  const fresh = useCardStore.getState().cards.get(cardId)
  if (fresh && fresh.md !== cleanMd) {
    useCardStore.getState().updateMd(cardId, cleanMd)
  }

  const cards = useCardStore.getState().cards
  const targets = extractWikilinkTargets(cleanMd).filter(
    (t) => t !== cardId && cards.has(t),
  )
  replaceWikilinks(cardId, targets)
}
