import { useEffect, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { cardVersions } from '../persistence/fsAdapter'
import type { CardVersion } from '../persistence/cardVersions'
import { isTauri } from '../persistence/tauriEnv'
import { pushHistory, syncWikilinks } from '../history/historyStore'
import { appToast } from '../app/dialogStore'
import { MarkdownView } from './MarkdownView'
import { firstLineTitle } from './firstLineTitle'
import { useCardVersionsStore } from './cardVersionsStore'
import { useCardInfoStore } from './cardInfoStore'

// 卡片版本紀錄(2026-11-01):左邊舊版清單、右邊唯讀預覽、還原。存版規則在 persistence/cardVersions.ts。
// 只有桌面版有:瀏覽器版的資料只在記憶體,沒有舊版可看

function fmtWhen(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const hm = d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
  const dayDiff = Math.round(
    (new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000,
  )
  if (dayDiff === 0) return `今天 ${hm}`
  if (dayDiff === 1) return `昨天 ${hm}`
  const md = `${d.getMonth() + 1}/${d.getDate()}`
  return d.getFullYear() === now.getFullYear() ? `${md} ${hm}` : `${d.getFullYear()}/${md} ${hm}`
}

function charCount(md: string): number {
  return md.replace(/\s+/g, '').length
}

function deltaLabel(oldMd: string, currentMd: string): string {
  const d = charCount(oldMd) - charCount(currentMd)
  if (d === 0) return '字數跟現在一樣'
  return d > 0 ? `比現在多 ${d} 字` : `比現在少 ${-d} 字`
}

// 卡片資訊面板裡的那一列。數量開面板時讀一次資料夾
export function CardVersionsEntry({ cardId }: { cardId: string }) {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    if (!isTauri()) return
    let alive = true
    void cardVersions.list(cardId).then((list) => {
      if (alive) setCount(list.length)
    })
    return () => {
      alive = false
    }
  }, [cardId])
  if (!isTauri()) return null
  return (
    <div className="cardbox-card-info-section">
      <button
        type="button"
        className="cardbox-card-info-section-head"
        onClick={() => {
          useCardVersionsStore.getState().open(cardId)
          useCardInfoStore.getState().close()
        }}
      >
        <span>⟲ 版本紀錄{count === null ? '' : ` (${count})`}</span>
      </button>
    </div>
  )
}

export function CardVersionsModal() {
  const cardId = useCardVersionsStore((s) => s.cardId)
  if (!cardId) return null
  // key:換一張卡就整個重來,不用在 effect 裡手動清狀態
  return <VersionsDialog key={cardId} cardId={cardId} />
}

function VersionsDialog({ cardId }: { cardId: string }) {
  const close = useCardVersionsStore((s) => s.close)
  const card = useCardStore((s) => s.cards.get(cardId))
  const [versions, setVersions] = useState<CardVersion[] | null>(null)
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // 跟卡片資訊面板同理:底下還開著的編輯器之後 flush 會蓋掉還原的內容
    useEditingStore.getState().setEditing(null)
    let alive = true
    void cardVersions.list(cardId).then((list) => {
      if (alive) setVersions(list)
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      window.removeEventListener('keydown', onKey)
    }
  }, [cardId, close])

  if (!card) return null
  const current = versions?.[selected]

  const onRestore = async () => {
    if (!current || busy) return
    setBusy(true)
    const now = useCardStore.getState().cards.get(cardId)
    if (!now) return close()
    // 先把現在的樣子存一版,還原錯了可以再還原回來
    await cardVersions.snapshotNow(now)
    const md = current.card.md
    pushHistory({ kind: 'setMd', id: cardId, beforeMd: now.md, afterMd: md })
    useCardStore.getState().updateMd(cardId, md)
    syncWikilinks(cardId, md)
    appToast(`已還原到 ${fmtWhen(current.card.updatedAt)} 的版本,原本的內容也存成一版了`, 'success')
    close()
  }

  return (
    <div className="cardbox-card-info-backdrop" onMouseDown={close}>
      <div
        className="cardbox-card-info-panel is-modal cardbox-versions-panel"
        role="dialog"
        aria-label="版本紀錄"
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="cardbox-card-info-header">
          <span className="cardbox-card-info-title">版本紀錄 · {firstLineTitle(card.md) || '(空白卡片)'}</span>
        </div>

        {versions === null ? (
          <div className="cardbox-versions-empty">讀取中…</div>
        ) : versions.length === 0 ? (
          <div className="cardbox-versions-empty">
            這張卡還沒有舊版。內容改過以後,每隔 10 分鐘以上再改,就會留下一版,每張卡最多留 20 版。
          </div>
        ) : (
          <div className="cardbox-versions-body">
            <div className="cardbox-versions-list" role="listbox" aria-label="舊版">
              {versions.map((v, i) => (
                <button
                  key={v.savedAt}
                  type="button"
                  role="option"
                  aria-selected={i === selected}
                  className={'cardbox-versions-item' + (i === selected ? ' is-selected' : '')}
                  onClick={() => setSelected(i)}
                >
                  <span className="cardbox-versions-when">{fmtWhen(v.card.updatedAt)}</span>
                  <span className="cardbox-versions-meta">{deltaLabel(v.card.md, card.md)}</span>
                  <span className="cardbox-versions-line">{firstLineTitle(v.card.md) || '(空白)'}</span>
                </button>
              ))}
            </div>
            <div className="cardbox-versions-preview">
              {/* inert:預覽裡的勾選框、問題集按鈕不能真的去改卡片 */}
              <div className="cardbox-card-body" inert>
                {current && <MarkdownView md={current.card.md} />}
              </div>
            </div>
          </div>
        )}

        <div className="cardbox-versions-footer cardbox-confirm-actions">
          <span className="cardbox-versions-hint">還原後,現在的內容也會先存成一版</span>
          <button type="button" onClick={close}>
            關閉
          </button>
          <button
            type="button"
            className="is-primary"
            disabled={!current || busy}
            onClick={() => void onRestore()}
          >
            還原這一版
          </button>
        </div>
      </div>
    </div>
  )
}
