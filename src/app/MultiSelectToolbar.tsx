import { useEffect, useRef, useState } from 'react'
import { useSelectionStore } from '../store/selectionStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { worldToScreen } from '../canvas/Viewport'
import { pushHistory, applyMetadataBatch, type MetadataBatchEntry } from '../history/historyStore'
import { deleteCards } from '../card/deleteCards'
import { isAiReady, aiUnavailableHint } from '../ai/askAi'
import { copyCombinedCards, exportCombinedCards } from '../persistence/combinedExport'
import { exportSelectedCardsAsSeparateFiles } from '../persistence/export'
import { useUiStore } from '../store/uiStore'
import { appConfirm, appToast } from './dialogStore'
import { IconAi, IconSection, IconMore, IconPalette } from '../card/icons'
import { ColorSwatchRow } from '../card/ColorSwatchRow'
import { extractCardTags } from '../card/tags'
import { useTagStore } from '../tag/tagStore'

// 多選浮動小工具列。當 selection ≥ 2 才顯示。
// 位置:選取範圍世界 bbox 上邊界中央 → 螢幕座標往上 12px
//
// 四組功能:
//  ✨ 問 AI:把選中卡當參考,丟給 Claude
//  🗂 排版:Align(6 向)+ Distribute(水平/垂直均分)
//  🎨 染色:直接一排色點(原本埋在「更多」裡,拉出來少一層)
//  ⋯ 更多:批次 tag / 合併匯出 / 批次刪除

type Popover = null | 'layout' | 'color' | 'more'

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
      if (p.x === to.x && p.y === to.y) return
      records.push({ id, fromX: p.x, fromY: p.y, toX: to.x, toY: to.y })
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

  // 批次加 tag:寫進每張卡的 metadata.tags(已有同 tag 跳過)
  // 2026-07-06:tag 改存 metadata,不再接到內文
  const addTagToAll = (raw: string) => {
    const tag = raw.trim().replace(/^#+/, '').trim()
    if (!tag) return
    const cardStore = useCardStore.getState()
    useTagStore.getState().registerTag(tag)
    const entries: MetadataBatchEntry[] = []
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      if (!card) continue
      const existing = extractCardTags(card)
      if (existing.includes(tag)) continue
      entries.push({ id, before: { tags: existing }, after: { tags: [...existing, tag] } })
    }
    applyMetadataBatch(entries)
    setTagInput('')
  }

  const onTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // IME 守衛(M26):注音/拼音按 Enter 選字不是提交
    if (e.nativeEvent.isComposing) return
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
    if (r.ok) appToast(`已匯出合併檔(${r.count} 卡)`, 'success')
    else if (r.reason && r.reason !== '已取消') appToast(`匯出失敗:${r.reason}`, 'error')
  }

  // 分別匯出:每張選中卡各存一個 .md,落在使用者選的資料夾(桌面版寫完自動打開)。
  // 跟「合併匯出」的差別:合併 = 一個檔;分別 = 一個資料夾 N 檔。
  const exportSeparate = async () => {
    setPopover(null)
    const r = await exportSelectedCardsAsSeparateFiles(ids)
    if (r.ok) appToast(`已匯出 ${r.count} 個 .md 檔`, 'success')
    else if (r.reason && r.reason !== '已取消') appToast(`匯出失敗:${r.reason}`, 'error')
  }

  const deleteAll = async () => {
    setPopover(null)
    if (!(await appConfirm(`刪除 ${ids.length} 張卡片?`, { title: '刪除卡片', danger: true }))) return
    // 共用 helper(H4+M18):一筆複合 history,Ctrl+Z 一次整批復原
    deleteCards(ids)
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
        onClick={() => setPopover((p) => (p === 'color' ? null : 'color'))}
        title="批次染色"
      >
        <IconPalette width={18} height={18} />
      </button>
      <button
        type="button"
        className="cardbox-mst-btn"
        onClick={() => setPopover((p) => (p === 'more' ? null : 'more'))}
        title="更多(批次 tag / 匯出 / 刪除)"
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
        <div className="cardbox-mst-popover">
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
          <div className="cardbox-mst-pop-label">合併匯出(併成一個檔)</div>
          <button
            type="button"
            className="cardbox-mst-add-btn"
            style={{ width: '100%' }}
            onClick={copyCombined}
            title="把選中卡片照版面/連結順序合併(自動加編號),只取筆記、不含原文區,複製到剪貼簿直接貼進 Word"
          >
            📋 複製合併內容(不含原文區)
          </button>
          <button
            type="button"
            className="cardbox-mst-add-btn"
            style={{ width: '100%', marginTop: 6 }}
            onClick={exportCombined}
            title="把選中卡片照版面/連結順序合成一個 .md / .txt 檔(含原文區),標題自動加流水號(1. 2. 3.…)"
          >
            📄 匯出合併檔(.md / .txt)
          </button>
          <div className="cardbox-mst-divider" />
          <div className="cardbox-mst-pop-label">分別匯出(每卡一個檔)</div>
          <button
            type="button"
            className="cardbox-mst-add-btn"
            style={{ width: '100%' }}
            onClick={exportSeparate}
            title="每張選中卡各存一個 .md 檔,放進你選的資料夾(桌面版寫完會自動打開資料夾)"
          >
            🗂 匯出成資料夾({ids.length} 個 .md)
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
