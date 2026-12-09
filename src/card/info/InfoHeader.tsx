import { useMemo } from 'react'
import { useCardStore, type Card } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { useUiStore } from '../../store/uiStore'
import { useCardTagPickerStore } from '../cardTagPickerStore'
import { extractCardTags } from '../tags'
import { InfoRow } from './InfoSection'
import { relativeTime, shortDate, titleOf } from './infoText'

// 側欄最上面:編號、標題、建立與修改時間、標籤(第 2 期)。
// 標籤以前是側欄的第三個分頁,列的是整個白板的所有標籤;現在只列這張卡的,
// 點一個標籤才在下面展開「同標籤的其他卡」,舊的「點標籤跳過去看」那條路還在。

export function InfoHeader({ card, onOpen }: { card: Card; onOpen: (id: string) => void }) {
  const selectedTag = useUiStore((s) => s.selectedTag)
  const tags = useMemo(() => extractCardTags(card), [card])
  // 只算字數:以空白切「字」對中文沒意義
  const charCount = card.md.replace(/\s+/g, '').length

  const addTag = () => {
    // 先退出編輯:編輯器還活著時改 metadata,會被它稍後的 flush 蓋掉(CardInfoPanel 記過這個坑)。
    // 側欄會記住最後一張卡,退出編輯後內容不會跟著清空
    useEditingStore.getState().setEditing(null)
    useCardTagPickerStore.getState().open(card.id)
  }

  return (
    <div className="cardbox-info-head" data-info-section="tags">
      <div className="cardbox-info-head-title">
        {card.luhmannId && <span className="cardbox-info-stamp">{card.luhmannId}</span>}
        <h2>{titleOf(card.md)}</h2>
      </div>
      <div className="cardbox-info-meta">
        {shortDate(card.createdAt)}建立 · {relativeTime(card.updatedAt)}改過 · {charCount} 字
      </div>
      <div className="cardbox-info-tags" aria-label="標籤">
        {tags.map((t) => (
          <button
            key={t}
            type="button"
            className={'cardbox-info-tag' + (t === selectedTag ? ' is-on' : '')}
            aria-pressed={t === selectedTag}
            title="看看還有哪些卡用這個標籤"
            onClick={() => useUiStore.getState().setSelectedTag(t === selectedTag ? null : t)}
          >
            #{t}
          </button>
        ))}
        <button type="button" className="cardbox-info-add-tag" onClick={addTag}>
          + 加標籤
        </button>
        {tags.length === 0 && <span className="cardbox-info-empty-inline">在卡片裡打 #標籤 也可以</span>}
      </div>
      {selectedTag && <SameTagList tag={selectedTag} selfId={card.id} onOpen={onOpen} />}
    </div>
  )
}

function SameTagList({ tag, selfId, onOpen }: { tag: string; selfId: string; onOpen: (id: string) => void }) {
  // 展開時才掃一次全部卡;不訂閱 cards,打字時不必跟著重掃
  const rows = useMemo(() => {
    const out: { id: string; title: string }[] = []
    useCardStore.getState().cards.forEach((c) => {
      if (c.id !== selfId && extractCardTags(c).includes(tag)) out.push({ id: c.id, title: titleOf(c.md) })
    })
    return out
  }, [tag, selfId])

  return (
    <div className="cardbox-info-sametag">
      <div className="cardbox-info-sametag-head">#{tag} 的其他卡 · {rows.length}</div>
      {rows.length === 0 ? (
        <p className="cardbox-info-empty">只有這張用了這個標籤。</p>
      ) : (
        rows.map((r) => <InfoRow key={r.id} cardId={r.id} title={r.title} onOpen={onOpen} />)
      )}
    </div>
  )
}
