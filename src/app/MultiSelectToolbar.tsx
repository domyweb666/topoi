import { useEffect, useRef, useState } from 'react'
import { useSelectionStore } from '../store/selectionStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { worldToScreen } from '../canvas/Viewport'
import { pushHistory, applyMetadataBatch, type MetadataBatchEntry } from '../history/historyStore'
import { isAiReady, aiUnavailableHint } from '../ai/askAi'
import { copyCombinedCards } from '../persistence/combinedExport'
import { useUiStore } from '../store/uiStore'
import { appToast } from './dialogStore'
import { failMessage } from './failMessage'
import { IconAi, IconSection, IconMore, IconPalette } from '../card/icons'
import { ColorSwatchRow } from '../card/ColorSwatchRow'
import { SelectionMenu } from './SelectionMenu'

// 多選浮動小工具列。當 selection ≥ 2 才顯示。
// 位置:選取範圍世界 bbox 上邊界中央 → 螢幕座標往上 12px
//
// 五顆鈕:
//  ✨ 問 AI:把選中卡當參考,丟給 AI 面板
//  🗂 排版:Align(6 向)+ Distribute(水平/垂直均分)—— 只在這裡,看著版面才會做的事
//  🎨 染色:直接一排色點,少一層
//  📋 複製:最常按的動作,拉到第一層一鍵完成
//  ⋯ 更多:開 SelectionMenu,跟右鍵選中卡是同一份(2026-09-12 兩個入口合併)

type Popover = null | 'layout' | 'color' | 'more'

export function MultiSelectToolbar() {
  const selectedIds = useSelectionStore((s) => s.selectedIds)
  const placements = useCardStore((s) => s.placements)
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const camZoom = useCameraStore((s) => s.zoom)
  const [popover, setPopover] = useState<Popover>(null)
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

  // 開 AiAssistantPanel 的多選 scope,讓使用者輸入問題對 AI 多輪對話。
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
      // 置中 / 均分會算出 .5,寫回前取整(理由見 card/roundPlacements.ts)
      const tx = Math.round(to.x)
      const ty = Math.round(to.y)
      if (p.x === tx && p.y === ty) return
      records.push({ id, fromX: p.x, fromY: p.y, toX: tx, toY: ty })
    })
    if (records.length === 0) return
    // 一次 set 整批移動(M3),不逐張 movePlacement 造成 N 次 Map 拷貝 + N 次通知
    cardStore.moveManyTo(records.map((r) => ({ id: r.id, x: r.toX, y: r.toY })))
    pushHistory({ kind: 'movePlacements', cards: records })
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

  // 批次染色:一次批次 set + 一筆複合 history(M3+M6),Ctrl+Z 整批還原
  const setColor = (color: string | null) => {
    const cardStore = useCardStore.getState()
    const entries: MetadataBatchEntry[] = []
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      if (!card) continue
      entries.push({ id, before: { color: card.metadata.color }, after: { color } })
    }
    applyMetadataBatch(entries)
    setPopover(null)
  }

  // 複製筆記:照版面 / 連結順序合併加編號,只取筆記、不含原文區,貼進 Word 就好
  const copyNotes = async () => {
    setPopover(null)
    const r = await copyCombinedCards(ids)
    if (r.ok) appToast(`已複製 ${r.count} 張卡的筆記,到 Word 直接貼上`, 'success')
    else if (r.reason) appToast(failMessage('複製', r.reason), 'error')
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
        className="ui-btn cardbox-mst-btn"
        onClick={onAskAi}
        title={`問 AI(用這 ${ids.length} 張卡當參考)`}
      >
        <IconAi width={18} height={18} />
      </button>
      <button
        type="button"
        className="ui-btn cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'layout' ? null : 'layout'))}
        title="排版"
      >
        <IconSection width={18} height={18} />
      </button>
      <button
        type="button"
        className="ui-btn cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'color' ? null : 'color'))}
        title="批次染色"
      >
        <IconPalette width={18} height={18} />
      </button>
      <button
        type="button"
        className="ui-btn cardbox-mst-btn"
        onClick={() => void copyNotes()}
        title={`複製 ${ids.length} 張卡的筆記(不含原文區),貼進 Word 直接用`}
      >
        <span className="cardbox-mst-glyph">📋</span>
      </button>
      <button
        type="button"
        className="ui-btn cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'more' ? null : 'more'))}
        title="更多(摘要 / 匯出 / 標籤 / 刪除)"
      >
        <IconMore width={18} height={18} />
      </button>

      {popover === 'color' && (
        <div className="cardbox-mst-popover">
          <div className="cardbox-mst-pop-label">批次染色</div>
          <ColorSwatchRow className="cardbox-mst-colors" onPick={setColor} />
        </div>
      )}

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
        <div className="cardbox-context-menu cardbox-mst-menu">
          <SelectionMenu ids={ids} onClose={() => setPopover(null)} />
        </div>
      )}
    </div>
  )
}
