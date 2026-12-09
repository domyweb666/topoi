import { useLinkStore } from '../link/linkStore'
import { useUiStore, type SidebarTab } from '../store/uiStore'
import { useEditingStore } from '../store/editingStore'
import './cardIndex.css'

// 方向 A 索引卡的兩個角(2026-12-09 第 3 期,docs/uiux-direction-a-plan-2026-12-09.md):
// 右上角印盧曼編號、左下到右下一列頁腳(標籤膠囊 + 連進來 / 連出去)。
// 兩塊都是疊在卡片上的絕對定位,不佔版面:卡高是 useEditorAutoFit / usePreviewAutoFit 照內容算的,
// 頁腳若進版面流,每張有標籤或連結的卡都會被重算長高、寫回磁碟,遠景 canvas 的格子公式也得跟著改。
// 遠景那份在 canvas/cardCanvasBadges.ts(編號章與連結數),改位置或字級要一起改。

// 頁腳最多直接列幾個標籤,其餘收成「+N」:卡寬 280 時兩個中文標籤加連結數剛好一列
const MAX_TAGS = 2

function openInfo(cardId: string, tab: SidebarTab): void {
  // 卡片資訊側欄顯示的是編輯中那張卡;捲到哪一區由 setSidebarTab 決定(RightSidebar)
  useUiStore.getState().setSidebarOpen(true)
  useUiStore.getState().setSidebarTab(tab)
  useEditingStore.getState().setEditing(cardId)
}

// 箭頭跟設計稿同一組路徑(Main.dc.html 的 .links),canvas 那邊照同一條折線畫
function Chevron({ dir }: { dir: 'in' | 'out' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={dir === 'in' ? 'M15 6 9 12l6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  )
}

export function CardFooter({ cardId, tags }: { cardId: string; tags: readonly string[] }) {
  // 兩張衍生表都是 O(1) 查;連出去 = 總數 − 連進來(linkStore 只存這兩張,不為頁腳多養一張)
  const inbound = useLinkStore((s) => s.inboundCountByCardId.get(cardId) ?? 0)
  const total = useLinkStore((s) => s.countByCardId.get(cardId) ?? 0)
  const outbound = Math.max(0, total - inbound)
  if (tags.length === 0 && total === 0) return null
  const shown = tags.slice(0, MAX_TAGS)
  const rest = tags.length - shown.length

  const countButton = (dir: 'in' | 'out', n: number) => (
    // button 而不是 span:鍵盤(cardKeyboard 的 CARD_TOOL_SELECTOR)與 Narrator 才拿得到
    <button
      type="button"
      tabIndex={-1}
      className="cardbox-card-foot-count"
      title={dir === 'in' ? `${n} 張卡連到這裡` : `連出去 ${n} 張卡`}
      aria-label={
        dir === 'in' ? `${n} 張卡連到這裡,開啟反向連結` : `連出去 ${n} 張卡,開啟連出去的清單`
      }
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        openInfo(cardId, dir === 'in' ? 'backlinks' : 'outgoing')
      }}
    >
      <Chevron dir={dir} />
      {n}
    </button>
  )

  return (
    <div className="cardbox-card-foot">
      {shown.length > 0 && (
        <div className="cardbox-card-foot-tags">
          {shown.map((t) => (
            <span key={t} className="cardbox-card-tag">
              #{t}
            </span>
          ))}
          {rest > 0 && <span className="cardbox-card-tag">+{rest}</span>}
        </div>
      )}
      {total > 0 && (
        <span className="cardbox-card-foot-links" aria-label="連結數">
          {countButton('in', inbound)}
          {countButton('out', outbound)}
        </span>
      )}
    </div>
  )
}

// 右上角:問題集 / 草稿角標排在左,盧曼編號章貼最右。沒有編號的卡不印章
export function CardCorner({
  luhmannId,
  draft,
  questions,
}: {
  luhmannId: string | undefined
  draft: boolean
  questions: { total: number; answered: number }
}) {
  const stamp = luhmannId?.trim() ?? ''
  if (!stamp && !draft && questions.total === 0) return null
  return (
    <div className="cardbox-card-corner">
      {questions.total > 0 ? (
        <span
          className="cardbox-question-badge"
          title={`${questions.total} 個問題,${questions.answered} 個已經有卡片回答`}
        >
          問題集 {questions.answered}/{questions.total}
        </span>
      ) : draft ? (
        <span className="cardbox-draft-badge">草稿</span>
      ) : null}
      {stamp && (
        <span className="cardbox-card-stamp" title={`盧曼編號 ${stamp}`}>
          {stamp}
        </span>
      )}
    </div>
  )
}
