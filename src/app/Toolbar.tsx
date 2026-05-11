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
import { screenToWorld } from '../canvas/Viewport'
import { AI_UNAVAILABLE_HINT, askClaude, isAiAvailable } from '../ai/claudeBridge'
import { buildSummaryPrompt, spawnAiCard } from '../ai/summarize'
import { pushHistory } from '../history/historyStore'
import { isTauriRuntime } from '../persistence/db'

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

  // 全域 keydown:Ctrl+G 建 Section
  // 為什麼放在 Toolbar 而不是 App.tsx:邏輯就近,Toolbar 本來就是這個動作的觸發點
  // 編輯中的卡片要排除這個快捷鍵,避免吃掉使用者打字
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
      <div className="cardbox-brand" aria-label="Topoi" title="Topoi">
        <svg viewBox="0 0 64 64" width="22" height="22" aria-hidden="true">
          <line x1="16" y1="20" x2="44" y2="16" stroke="currentColor" strokeWidth="2.5" />
          <line x1="44" y1="16" x2="48" y2="44" stroke="currentColor" strokeWidth="2.5" />
          <line x1="16" y1="20" x2="32" y2="48" stroke="currentColor" strokeWidth="2.5" />
          <line x1="48" y1="44" x2="32" y2="48" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="16" cy="20" r="4" fill="currentColor" />
          <circle cx="44" cy="16" r="6" fill="currentColor" />
          <circle cx="48" cy="44" r="3.5" fill="currentColor" />
          <circle cx="32" cy="48" r="4.5" fill="currentColor" />
        </svg>
        <span className="cardbox-brand-word">Topoi</span>
      </div>
      <button
        type="button"
        onClick={() => createSectionFromSelectionOrCenter()}
        title="Ctrl+G 建立 Section"
      >
        {sectionLabel}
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
      <button
        type="button"
        onClick={debugSnapFirstVisibleCard}
        title="把第一張看得到的卡用 useCardSnapshot 同樣參數跑一次 html-to-image,把結果存成 PNG。用來比對 medium tier 為什麼跟 DOM 不一樣"
      >
        🐞 Debug snap
      </button>
    </div>
  )
}

// Debug: 用 useCardSnapshot 完全相同的 toCanvas 參數拍第一張在 DOM 裡的卡,
// 把 PNG 存到 $APPDATA/cardbox/debug-snap-*.png(Tauri)或瀏覽器 download(web)。
// 輸出的圖就是 medium tier 看到的那張 bitmap 的原圖,可以跟卡片實際 DOM 截圖並排比對。
async function debugSnapFirstVisibleCard(): Promise<void> {
  const root = document.querySelector<HTMLElement>('[data-card]')
  if (!root) {
    alert('找不到任何掛在 DOM 上的卡片')
    return
  }
  const cardId = root.getAttribute('data-card') ?? 'unknown'
  try {
    const { toCanvas, getFontEmbedCSS } = await import('html-to-image')
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready
    }
    const fontEmbedCSS = await getFontEmbedCSS(document.body)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const canvas = await toCanvas(root, {
      pixelRatio: dpr,
      cacheBust: false,
      fontEmbedCSS,
      backgroundColor: '#ffffff',
    })
    const filename = `debug-snap-${cardId}-${Date.now()}.png`
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    )
    if (!blob) {
      alert('toBlob 失敗')
      return
    }
    console.log('[debug-snap]', {
      cardId,
      cardClientWidth: root.clientWidth,
      cardClientHeight: root.clientHeight,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      dpr,
      fontEmbedCSSLength: fontEmbedCSS.length,
      fontEmbedCSSSample: fontEmbedCSS.slice(0, 400),
    })
    if (isTauriRuntime()) {
      const { BaseDirectory, mkdir, writeFile } = await import('@tauri-apps/plugin-fs')
      await mkdir('cardbox', { recursive: true, baseDir: BaseDirectory.AppData })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const relPath = `cardbox/${filename}`
      await writeFile(relPath, bytes, { baseDir: BaseDirectory.AppData })
      alert(`已存到 $APPDATA\\${relPath}\n(Windows 通常是 C:\\Users\\<user>\\AppData\\Roaming\\${relPath.replace(/\//g, '\\')})`)
    } else {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
    }
  } catch (err) {
    console.error('[debug-snap] failed', err)
    alert(`debug snap 失敗: ${(err as Error).message}`)
  }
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
