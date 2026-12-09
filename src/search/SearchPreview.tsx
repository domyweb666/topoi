import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { MarkdownView } from '../card/MarkdownView'
import { extractCardTags } from '../card/tags'
import { SearchMinimap } from './SearchMinimap'
import { cardTitle, editedAgo, mdWithoutTitle } from './searchCardText'

// 右欄:選中那張卡的全文預覽 + 它在白板上的位置。
// 內文走 MarkdownView(白板上靜態卡同一套渲染,不掛 Slate),跟卡片上看到的一樣
export function SearchPreview({ cardId, onJump }: { cardId: string | null; onJump: () => void }) {
  const card = useCardStore((s) => (cardId ? s.cards.get(cardId) : undefined))
  const inbound = useLinkStore((s) => (cardId ? (s.inboundCountByCardId.get(cardId) ?? 0) : 0))
  const total = useLinkStore((s) => (cardId ? (s.countByCardId.get(cardId) ?? 0) : 0))
  if (!cardId || !card) {
    return <div className="cardbox-search-preview is-empty">選一筆結果,這裡會顯示整張卡</div>
  }
  const tags = extractCardTags(card)
  const outbound = Math.max(0, total - inbound)
  const body = mdWithoutTitle(card.md)
  return (
    <div className="cardbox-search-preview">
      <div className="cardbox-search-preview-head">
        <h2>{cardTitle(card.md)}</h2>
        {card.luhmannId && <span className="cardbox-search-stamp">{card.luhmannId}</span>}
      </div>
      {body.trim() && (
        <div className="cardbox-search-preview-body">
          {/* 套白板卡片的 cardbox-card-body,段落間距跟卡片上一樣(卡片版本視窗同一招);
              inert:預覽裡的勾選框、問題集按鈕不能真的去改卡片 */}
          <div className="cardbox-card-body" inert>
            <MarkdownView md={body} />
          </div>
        </div>
      )}
      <div className="cardbox-search-preview-meta">
        {tags.slice(0, 3).map((t) => (
          <span key={t} className="cardbox-search-tag">
            #{t}
          </span>
        ))}
        <span>
          被 {inbound} 張卡連到 · 連出去 {outbound} 張 · {editedAgo(card.updatedAt)}
        </span>
      </div>
      <div className="cardbox-search-preview-label">在白板上的位置</div>
      <SearchMinimap cardId={cardId} />
      <div className="cardbox-search-preview-actions">
        <button type="button" className="cardbox-search-jump" onClick={onJump}>
          飛過去
          <kbd>Enter</kbd>
        </button>
      </div>
    </div>
  )
}
