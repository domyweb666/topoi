import { useEffect, useState } from 'react'
import {
  exportAllCardsAsMarkdown,
  exportCardsAsPdf,
  exportCardsAsPng,
} from '../persistence/export'
import { useSelectionStore } from '../store/selectionStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useSectionStore } from '../section/sectionStore'
import { bboxOfPlacements } from '../section/sectionGeometry'
import { SECTION_COLORS } from '../section/SectionEditor'
import { ensureTodayJournal } from '../journal/journal'
import { screenToWorld } from '../canvas/Viewport'
import { AI_UNAVAILABLE_HINT, askClaude, isAiAvailable } from '../ai/claudeBridge'
import { buildSummaryPrompt, spawnAiCard } from '../ai/summarize'
import { pushHistory } from '../history/historyStore'

// 左上工具列。匯出按鈕若有多選 → 對選中的卡片操作;沒選 → 全部
// 階段 6 chunk C1 / C2:加「+ Section」與「Today」
export function Toolbar() {
  const [busy, setBusy] = useState<null | 'md' | 'png' | 'pdf'>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const selectedIds = useSelectionStore((s) => s.selectedIds)
  const aiOk = isAiAvailable()

  const targetIds = (): string[] | null => (selectedIds.size > 0 ? Array.from(selectedIds) : null)

  const handle = async (
    kind: 'md' | 'png' | 'pdf',
    fn: () => Promise<{ ok: boolean; count: number; reason?: string }>,
  ) => {
    if (busy) return
    setBusy(kind)
    try {
      const res = await fn()
      if (res.ok) {
        console.log(`[export ${kind}] 匯出 ${res.count} 張`)
      } else if (res.reason && res.reason !== '已取消') {
        window.alert(`匯出失敗:${res.reason}`)
      }
    } catch (err) {
      console.error('[export]', err)
      window.alert('匯出失敗,請看 console')
    } finally {
      setBusy(null)
    }
  }

  const scopeLabel = selectedIds.size > 0 ? `(選中 ${selectedIds.size})` : '(全部)'

  // 全域 keydown:Ctrl+G 建 Section / Ctrl+Shift+T 跳今日 journal
  // 為什麼放在 Toolbar 而不是 App.tsx:邏輯就近,Toolbar 本來就是這兩個動作的觸發點
  // 編輯中的卡片要排除這些快捷鍵,避免吃掉使用者打字
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 在 contenteditable / input / textarea 上按時略過
      const tgt = e.target as HTMLElement | null
      if (tgt) {
        if (tgt.isContentEditable) return
        const tag = tgt.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        createSectionFromSelectionOrCenter()
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        ensureTodayJournal()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const sectionLabel = selectedIds.size >= 2 ? `框選 ${selectedIds.size} 卡 → Section` : '+ Section'

  // D3:多選 ≥ 2 → AI 摘要新卡
  const canSummarize = selectedIds.size >= 2 && aiOk && !aiBusy
  const summarizeTooltip = !aiOk
    ? AI_UNAVAILABLE_HINT
    : selectedIds.size < 2
      ? '請先多選 2 張以上卡片'
      : `用 claude 摘要這 ${selectedIds.size} 張卡的共同主題`
  const onSummarize = async () => {
    if (!canSummarize) return
    setAiBusy(true)
    try {
      const placements = useCardStore.getState().placements
      const cardsMap = useCardStore.getState().cards
      const ids = Array.from(selectedIds)
      const cards = ids.map((id) => cardsMap.get(id)).filter((c): c is NonNullable<typeof c> => !!c)
      if (cards.length < 2) return

      // 算 selection bbox(只用 placement,不用 sectionGeometry 的 padding 變體
      // — 我們要原始 bbox,自己加 80px 上方 offset)
      let minX = Infinity, minY = Infinity, maxX = -Infinity
      for (const id of ids) {
        const p = placements.get(id)
        if (!p) continue
        if (p.x < minX) minX = p.x
        if (p.y < minY) minY = p.y
        if (p.x + p.width > maxX) maxX = p.x + p.width
      }
      const NEW_W = 320
      const placeX = (minX + maxX) / 2 - NEW_W / 2
      const placeY = minY - 80 - 220 // 80px 間隔 + 預估高 220 → 整張在 selection 上方

      const prompt = buildSummaryPrompt(cards)
      const reply = await askClaude(prompt)
      spawnAiCard({
        md: reply,
        metadata: {
          aiSummaryOf: ids,
        },
        sourceCardIds: ids,
        placement: { x: placeX, y: placeY, width: NEW_W, height: 220 },
      })
    } catch (err) {
      console.error('[ai summary]', err)
      window.alert(`摘要失敗:${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <div className="cardbox-toolbar">
      <button
        type="button"
        onClick={() => createSectionFromSelectionOrCenter()}
        title="Ctrl+G 建立 Section"
      >
        {sectionLabel}
      </button>
      <button
        type="button"
        onClick={() => ensureTodayJournal()}
        title="Ctrl+Shift+T 跳到今日 journal"
      >
        📅 Today
      </button>
      {selectedIds.size >= 2 && (
        <button
          type="button"
          onClick={onSummarize}
          disabled={!canSummarize}
          title={summarizeTooltip}
          data-ai-button="summarize"
        >
          {aiBusy ? '摘要中…' : `✨ 摘要 ${selectedIds.size} 卡`}
        </button>
      )}
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('md', exportAllCardsAsMarkdown)}
        title="匯出全部卡片為 .md 檔(資料夾或 zip)"
      >
        {busy === 'md' ? '匯出中…' : '📥 .md'}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('png', () => exportCardsAsPng(targetIds()))}
        title={`匯出${scopeLabel}為 PNG`}
      >
        {busy === 'png' ? '匯出中…' : `🖼 PNG ${scopeLabel}`}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => handle('pdf', () => exportCardsAsPdf(targetIds()))}
        title={`匯出${scopeLabel}為 PDF(一卡一頁)`}
      >
        {busy === 'pdf' ? '匯出中…' : `📄 PDF ${scopeLabel}`}
      </button>
    </div>
  )
}

// 建立 section:選中 ≥ 2 張卡 → 用其 bbox + padding;否則在視口中央放 400×300 空 section
function createSectionFromSelectionOrCenter(): void {
  const selIds = useSelectionStore.getState().selectedIds
  const placements = useCardStore.getState().placements

  let frame: { x: number; y: number; width: number; height: number } | null = null
  if (selIds.size >= 2) {
    frame = bboxOfPlacements(selIds, placements, 80)
  }
  if (!frame) {
    // 視口中央世界座標
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280
    const h = typeof window !== 'undefined' ? window.innerHeight : 720
    const c = screenToWorld(w / 2, h / 2, useCameraStore.getState())
    const W = 400
    const H = 300
    frame = { x: c.x - W / 2, y: c.y - H / 2, width: W, height: H }
  }

  const id = crypto.randomUUID()
  const section = {
    id,
    label: 'Section',
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    color: SECTION_COLORS[0],
    createdAt: Date.now(),
  }
  useSectionStore.getState().addSection(section)
  pushHistory({ kind: 'addSection', section })
  // 建立完要清掉多選(避免 Del 之類誤刪框內所有卡)
  if (selIds.size > 0) useSelectionStore.getState().clear()
  // 不主動進編輯 SectionEditor;label 雙擊或右鍵才開,避免每次建都跳 modal 干擾
}
