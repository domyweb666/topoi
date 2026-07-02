import { useEffect, useRef, useState } from 'react'
import { useSelectionStore } from '../store/selectionStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { worldToScreen } from '../canvas/Viewport'
import { pushHistory } from '../history/historyStore'
import { isAiReady, aiUnavailableHint } from '../ai/askAi'
import { copyCombinedCards, exportCombinedCards } from '../persistence/combinedExport'
import { useUiStore } from '../store/uiStore'
import { appConfirm, appToast } from './dialogStore'
import { IconAi, IconSection, IconMore } from '../card/icons'

// 多選浮動小工具列。當 selection ≥ 2 才顯示。
// 位置:選取範圍世界 bbox 上邊界中央 → 螢幕座標往上 12px
//
// 三組功能:
//  ✨ 問 AI:把選中卡當參考,丟給 Claude
//  🗂 排版:Align(6 向)+ Distribute(水平/垂直均分)
//  ⋯ 更多:批次染色 / 批次刪除

const CARD_COLORS = [
  null,
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#8b5cf6',
  '#0f0f17',
] as const

type Popover = null | 'layout' | 'more'

export function MultiSelectToolbar() {
  const selectedIds = useSelectionStore((s) => s.selectedIds)
  const placements = useCardStore((s) => s.placements)
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const camZoom = useCameraStore((s) => s.zoom)
  const [popover, setPopover] = useState<Popover>(null)
  const [tagInput, setTagInput] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  // 點外面收掉 popover
  useEffect(() => {
    if (!popover) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) setPopover(null)
    }
    const tid = setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    return () => {
      clearTimeout(tid)
      window.removeEventListener('mousedown', onDown)
    }
  }, [popover])

  if (selectedIds.size < 2) return null

  // 計算 selection world bbox
  const ids = Array.from(selectedIds)
  let minX = Infinity, minY = Infinity, maxX = -Infinity
  let valid = 0
  for (const id of ids) {
    const p = placements.get(id)
    if (!p) continue
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x + p.width > maxX) maxX = p.x + p.width
    valid++
  }
  if (valid === 0) return null

  const cam = { x: camX, y: camY, zoom: camZoom }
  const top = worldToScreen((minX + maxX) / 2, minY, cam)

  // 改成「開 AskAiModal 多選版」,讓使用者輸入問題對 AI 多輪對話。
  // 之前直接呼叫 askClaude + spawnAiCard 會跳過對話框,使用者反映「無法觸發 AI 對話」
  const onAskAi = () => {
    if (!isAiReady()) {
      appToast(aiUnavailableHint(), 'error')
      return
    }
    setPopover(null)
    useUiStore.getState().setAskAiMultiIds(ids)
  }

  // 排版動作 — 全部回傳新的 (id → {x,y}) 後一次套用 + push history
  // popover 故意不關掉:讓使用者連續點「靠左 → 垂直均分」之類的多步操作而不必每次重開
  const applyMoves = (
    moves: Map<string, { x: number; y: number }>,
  ) => {
    const cardStore = useCardStore.getState()
    const records: { id: string; fromX: number; fromY: number; toX: number; toY: number }[] = []
    moves.forEach((to, id) => {
      const p = cardStore.placements.get(id)
      if (!p) return
      if (p.x === to.x && p.y === to.y) return
      records.push({ id, fromX: p.x, fromY: p.y, toX: to.x, toY: to.y })
      cardStore.movePlacement(id, to.x, to.y)
    })
    if (records.length > 0) pushHistory({ kind: 'movePlacements', cards: records })
  }

  const alignH = (mode: 'left' | 'center' | 'right') => {
    const sel = ids.map((id) => placements.get(id)).filter((p): p is NonNullable<typeof p> => !!p)
    if (sel.length < 2) return
    const xs = sel.map((p) => p.x)
    const xMins = Math.min(...xs)
    const xMaxs = Math.max(...sel.map((p) => p.x + p.width))
    const moves = new Map<string, { x: number; y: number }>()
    for (const p of sel) {
      const nx =
        mode === 'left'
          ? xMins
          : mode === 'right'
            ? xMaxs - p.width
            : (xMins + xMaxs) / 2 - p.width / 2
      moves.set(p.cardId, { x: nx, y: p.y })
    }
    applyMoves(moves)
  }

  const alignV = (mode: 'top' | 'middle' | 'bottom') => {
    const sel = ids.map((id) => placements.get(id)).filter((p): p is NonNullable<typeof p> => !!p)
    if (sel.length < 2) return
    const yMins = Math.min(...sel.map((p) => p.y))
    const yMaxs = Math.max(...sel.map((p) => p.y + p.height))
    const moves = new Map<string, { x: number; y: number }>()
    for (const p of sel) {
      const ny =
        mode === 'top'
          ? yMins
          : mode === 'bottom'
            ? yMaxs - p.height
            : (yMins + yMaxs) / 2 - p.height / 2
      moves.set(p.cardId, { x: p.x, y: ny })
    }
    applyMoves(moves)
  }

  const distribute = (axis: 'h' | 'v') => {
    const sel = ids
      .map((id) => placements.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p)
    if (sel.length < 3) return
    const sorted = sel.slice().sort((a, b) =>
      axis === 'h' ? a.x - b.x : a.y - b.y,
    )
    const first = sorted[0]
    const last = sorted[sorted.length - 1]
    const startEdge = axis === 'h' ? first.x + first.width : first.y + first.height
    const endEdge = axis === 'h' ? last.x : last.y
    // 中間 N-2 張卡的「卡與卡之間」總空間
    const middle = sorted.slice(1, -1)
    const middleSize = middle.reduce(
      (acc, p) => acc + (axis === 'h' ? p.width : p.height),
      0,
    )
    const totalGap = endEdge - startEdge - middleSize
    if (totalGap < 0) return
    const gap = totalGap / (middle.length + 1)
    const moves = new Map<string, { x: number; y: number }>()
    let cursor = startEdge + gap
    for (const p of middle) {
      if (axis === 'h') {
        moves.set(p.cardId, { x: cursor, y: p.y })
        cursor += p.width + gap
      } else {
        moves.set(p.cardId, { x: p.x, y: cursor })
        cursor += p.height + gap
      }
    }
    applyMoves(moves)
  }

  const setColor = (color: string | null) => {
    const cardStore = useCardStore.getState()
    for (const id of ids) cardStore.setMetadata(id, { color })
    setPopover(null)
  }

  // 批次加 tag:把 #tag 接到每張卡 md 末尾(已有同 tag 跳過)
  // 為什麼用 md 而不是 metadata:cardbox tag 是 inline #tag(extractTags 從 md 抓),
  // 寫 metadata 會導致 RightSidebar Tags 看不到
  const addTagToAll = (raw: string) => {
    const tag = raw.trim().replace(/^#+/, '').trim()
    if (!tag) return
    const cardStore = useCardStore.getState()
    // 比對既有 #tag(支援中英數,不要碰到 markdown heading 之類)
    const re = new RegExp(`#${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{Script=Han}A-Za-z0-9_-])`, 'u')
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      if (!card) continue
      if (re.test(card.md)) continue
      const sep = card.md.endsWith('\n') || card.md.length === 0 ? '' : '\n'
      cardStore.updateMd(id, `${card.md}${sep}#${tag}`)
    }
    setTagInput('')
  }

  const onTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addTagToAll(tagInput)
    }
  }

  // 依連結複製:同一套排序 + 編號,直接進剪貼簿,切到 Word 貼上就好
  const copyCombined = async () => {
    setPopover(null)
    const r = await copyCombinedCards(ids)
    if (r.ok) appToast(`已複製 ${r.count} 張卡,到 Word 直接貼上`, 'success')
    else if (r.reason) appToast(`複製失敗:${r.reason}`, 'error')
  }

  // 合併匯出:把選中卡片照連結結構排序,合成一個 .md / .txt 檔。
  // 格式每次問(使用者選「每次讓我選」):確定 = .md,取消 = .txt
  const exportCombined = async () => {
    setPopover(null)
    const md = await appConfirm('要匯出成哪種格式?', {
      title: '匯出格式',
      confirmLabel: 'Markdown (.md)',
      cancelLabel: '純文字 (.txt)',
    })
    const r = await exportCombinedCards(ids, md ? 'md' : 'txt')
    if (!r.ok && r.reason && r.reason !== '已取消') {
      appToast(`匯出失敗:${r.reason}`, 'error')
    }
  }

  const deleteAll = async () => {
    setPopover(null)
    if (!(await appConfirm(`刪除 ${ids.length} 張卡片?`, { title: '刪除卡片', danger: true }))) return
    const cardStore = useCardStore.getState()
    const linkStore = useLinkStore.getState()
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      const placement = cardStore.placements.get(id)
      const affectedLinks: Link[] = []
      linkStore.links.forEach((l) => {
        if (l.fromId === id || l.toId === id) affectedLinks.push(l)
      })
      linkStore.removeLinksForCard(id)
      cardStore.removeCard(id)
      if (card && placement) pushHistory({ kind: 'removeCard', card, placement, affectedLinks })
    }
    useSelectionStore.getState().clear()
  }

  // 浮動位置:bbox 頂端中央往上 56px
  const x = top.x
  const y = Math.max(56, top.y - 56)

  return (
    <div
      ref={ref}
      className="cardbox-multiselect-toolbar"
      style={{ left: x, top: y, transform: 'translateX(-50%)' }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="cardbox-mst-btn"
        onClick={onAskAi}
        title={`問 AI(用這 ${ids.length} 張卡當參考)`}
      >
        <IconAi width={18} height={18} />
      </button>
      <button
        type="button"
        className="cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'layout' ? null : 'layout'))}
        title="排版"
      >
        <IconSection width={18} height={18} />
      </button>
      <button
        type="button"
        className="cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'more' ? null : 'more'))}
        title="更多(批次染色 / 刪除)"
      >
        <IconMore width={18} height={18} />
      </button>

      {popover === 'layout' && (
        <div className="cardbox-mst-popover">
          <div className="cardbox-mst-pop-label">水平對齊</div>
          <div className="cardbox-mst-row">
            <button type="button" onClick={() => alignH('left')} title="靠左">⫷</button>
            <button type="button" onClick={() => alignH('center')} title="水平置中">┃</button>
            <button type="button" onClick={() => alignH('right')} title="靠右">⫸</button>
          </div>
          <div className="cardbox-mst-pop-label">垂直對齊</div>
          <div className="cardbox-mst-row">
            <button type="button" onClick={() => alignV('top')} title="靠上">⊤</button>
            <button type="button" onClick={() => alignV('middle')} title="垂直置中">⊕</button>
            <button type="button" onClick={() => alignV('bottom')} title="靠下">⊥</button>
          </div>
          <div className="cardbox-mst-pop-label">均分</div>
          <div className="cardbox-mst-row">
            <button type="button" onClick={() => distribute('h')} title="水平均分(≥3)">↔</button>
            <button type="button" onClick={() => distribute('v')} title="垂直均分(≥3)">↕</button>
          </div>
        </div>
      )}

      {popover === 'more' && (
        <div className="cardbox-mst-popover">
          <div className="cardbox-mst-pop-label">批次染色</div>
          <div className="cardbox-mst-colors">
            {CARD_COLORS.map((c, i) => (
              <button
                key={i}
                type="button"
                className="cardbox-color-swatch"
                style={{
                  background: c ?? 'transparent',
                  border: c ? '1px solid rgba(0,0,0,0.05)' : '1px dashed #c8c8d0',
                }}
                onClick={() => setColor(c)}
                title={c ?? '無色'}
              >
                {c === null && <span style={{ fontSize: 11, color: '#9b9bab' }}>×</span>}
              </button>
            ))}
          </div>
          <div className="cardbox-mst-divider" />
          <div className="cardbox-mst-pop-label">批次加 tag</div>
          <div className="cardbox-mst-row">
            <input
              type="text"
              className="cardbox-mst-input"
              placeholder="輸入 tag 名稱(不用 #),Enter"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={onTagKeyDown}
            />
            <button
              type="button"
              className="cardbox-mst-add-btn"
              onClick={() => addTagToAll(tagInput)}
              disabled={tagInput.trim().length === 0}
              title="加到所有選中卡"
            >
              ＋
            </button>
          </div>
          <div className="cardbox-mst-divider" />
          <div className="cardbox-mst-pop-label">合併匯出</div>
          <button
            type="button"
            className="cardbox-mst-add-btn"
            style={{ width: '100%' }}
            onClick={copyCombined}
            title="把選中卡片照連結順序合併(自動加編號),複製到剪貼簿,直接貼進 Word"
          >
            📋 依連結複製 {ids.length} 卡
          </button>
          <button
            type="button"
            className="cardbox-mst-add-btn"
            style={{ width: '100%', marginTop: 6 }}
            onClick={exportCombined}
            title="把選中卡片照連結順序合成一個 .md / .txt 檔,標題自動加流水號(1. 2. 3.…)"
          >
            ⬇ 依連結匯出 {ids.length} 卡(自動加編號)
          </button>
          <div className="cardbox-mst-divider" />
          <button
            type="button"
            className="cardbox-mst-danger"
            onClick={() => void deleteAll()}
          >
            🗑 刪除選中 {ids.length} 卡
          </button>
        </div>
      )}
    </div>
  )
}
