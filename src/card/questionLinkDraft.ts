import { useCardStore } from '../store/cardStore'
import { useLinkDraft } from '../link/linkDraft'
import { writeAndSyncWikilinks } from './editor/wikilinkSync'
import { answerQuestionInMd } from './questionSet'

// 問題集的一條問題可以直接拉一條線到白板上的某張卡,把那張卡當作這題的答案
// (多米 2026-10-31 第七輪)。走既有的拉線機制(useLinkDraft + useLinkDraftGlobal
// 的 window listener,hover 高亮、禁連自己都現成),只是放開時不建一般連線,
// 改呼叫 onDrop:編輯中的卡在 Slate 裡插 card-ref 節點,沒在編輯的卡直接改
// markdown。真正的連線由 wikilink 同步長出來,跟手打 [[卡片]] 一樣。
//
// 放大編輯沒有 data-card 祖先、也看不到白板,拉不了 → 回傳 false,呼叫端不開始。

export function startQuestionLinkDraft(
  handle: HTMLElement,
  onDrop: (targetId: string, fromCardId: string) => void,
): boolean {
  const cardId = handle.closest<HTMLElement>('[data-card]')?.dataset.card
  if (!cardId) return false
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return false
  const draft = useLinkDraft.getState()
  draft.start(cardId, 'card', p.x + p.width / 2, p.y + p.height / 2)
  draft.setOnDrop((targetId) => onDrop(targetId, cardId))
  return true
}

// 沒在編輯的卡:改 markdown 的第 n 條問題,順便同步連線
export function answerQuestionOnCard(cardId: string, n: number, targetId: string): void {
  const card = useCardStore.getState().cards.get(cardId)
  if (!card) return
  const md = answerQuestionInMd(card.md, n, targetId)
  if (md !== card.md) writeAndSyncWikilinks(cardId, md)
}
