import { useEffect, useRef } from 'react'
import { useCardStore } from '../store/cardStore'
import { pushHistory, applyMetadataBatch, type MetadataBatchEntry } from '../history/historyStore'
import { deleteCards } from './deleteCards'
import {
  exportCardsAsPdf,
  exportCardsAsPng,
  exportSingleCardAsMarkdown,
  exportSelectedCardsAsSeparateFiles,
} from '../persistence/export'
import { exportCombinedCards } from '../persistence/combinedExport'
import { useCardContextMenu } from './cardContextMenuStore'
import { useCardInfoStore } from './cardInfoStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { askAi, isAiReady, aiUnavailableHint } from '../ai/askAi'
import { buildSummaryPrompt, spawnAiCard } from '../ai/summarize'
import { suggestLinks } from '../ai/linkSuggest'
import { appConfirm, appToast } from '../app/dialogStore'
import { ColorSwatchRow } from './ColorSwatchRow'
import { acquireSnapMenuBusy } from '../canvas/snapshotScheduler'

// M22:摘要進行中的防重入旗標。close() 後選單就 unmount,component state 活不過
// askAi 往返,用模組級旗標才擋得住「以為沒反應再點一次」長出兩張重複摘要卡
let summarizeInFlight = false

// 單一全域選單(放在 App 裡 mount 一次)
// 點空白 / Esc / 點選項都會關
export function CardContextMenu() {
  const cardId = useCardContextMenu((s) => s.cardId)
  const x = useCardContextMenu((s) => s.x)
  const y = useCardContextMenu((s) => s.y)
  const close = useCardContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!cardId) return
    // 卡片選單開著期間暫停快照(換色 / Default size / Fit to content 這些會改 md/尺寸)
    const releaseSnap = acquireSnapMenuBusy()
    const onOutside = (e: MouseEvent) => {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    // 用 setTimeout 推到下一輪,避免「打開選單那次的 mouseup」立刻被當成 outside click
    const tid = setTimeout(() => {
      window.addEventListener('mousedown', onOutside)
      window.addEventListener('keydown', onKey)
    }, 0)
    return () => {
      releaseSnap()
      clearTimeout(tid)
      window.removeEventListener('mousedown', onOutside)
      window.removeEventListener('keydown', onKey)
    }
  }, [cardId, close])

  if (!cardId) return null

  const card = useCardStore.getState().cards.get(cardId)
  if (!card) return null

  // 匯出動作:成功 / 取消 / 失敗都給 toast,避免桌面版「按了沒反應」
  const fireExport = (
    label: string,
    fn: () => Promise<{ ok: boolean; reason?: string }>,
  ) => {
    close()
    Promise.resolve()
      .then(fn)
      .then((r) => {
        if (r.ok) appToast(`已匯出${label}`, 'success')
        else if (r.reason && r.reason !== '已取消') appToast(`匯出失敗:${r.reason}`, 'error')
      })
      .catch((err) => {
        console.error('[context menu export]', err)
        appToast('匯出失敗,請看 console', 'error')
      })
  }

  const onExportPng = () => fireExport(' PNG', () => exportCardsAsPng([cardId]))
  const onExportPdf = () => fireExport(' PDF', () => exportCardsAsPdf([cardId]))
  const onExportMd = () => fireExport(' .md', () => exportSingleCardAsMarkdown(card))
  const aiOk = isAiReady()
  const currentColor = card.metadata.color ?? null
  const onColorClick = (c: string | null) => {
    useCardStore.getState().setMetadata(cardId, { color: c })
  }

  // 卡片資訊:關掉右鍵選單,在原位置開資訊面板
  const onOpenInfo = () => {
    const ax = x
    const ay = y
    close()
    useCardInfoStore.getState().open(cardId, ax, ay)
  }

  // Default size:回到 480×320(對齊 makeNewCard 預設,Heptabase 視覺)
  const onDefaultSize = () => {
    close()
    const p = useCardStore.getState().placements.get(cardId)
    if (!p) return
    pushHistory({
      kind: 'resizeCard',
      id: cardId,
      before: { x: p.x, y: p.y, width: p.width, height: p.height },
      after: { x: p.x, y: p.y, width: 480, height: 320 },
    })
    useCardStore.getState().setPlacementBox(cardId, p.x, p.y, 480, 320)
  }

  // Fit to content:量測實際內容高度後縮到合適大小
  // 用 querySelector 取此卡的 .cardbox-card-body scrollHeight,寬度保留
  const onFitToContent = () => {
    close()
    const p = useCardStore.getState().placements.get(cardId)
    if (!p) return
    // 等下一個 frame,讓 close() 後的 DOM 穩下來
    requestAnimationFrame(() => {
      const cardEl = document.querySelector<HTMLElement>(`[data-card="${cardId}"]`)
      if (!cardEl) return
      const body = cardEl.querySelector<HTMLElement>('.cardbox-card-body')
      // 編輯中沒有 .cardbox-card-body,改抓 contenteditable
      const measureEl = body ?? cardEl.querySelector<HTMLElement>('[contenteditable="true"]')
      if (!measureEl) return
      // 預留 padding(卡片本身 16+16 = 32)+ tag chip 區
      const contentHeight = measureEl.scrollHeight
      const newH = Math.max(80, Math.min(1200, contentHeight + 40))
      pushHistory({
        kind: 'resizeCard',
        id: cardId,
        before: { x: p.x, y: p.y, width: p.width, height: p.height },
        after: { x: p.x, y: p.y, width: p.width, height: newH },
      })
      useCardStore.getState().setPlacementBox(cardId, p.x, p.y, p.width, newH)
    })
  }
  const onAskAi = () => {
    if (!aiOk) return
    close()
    useUiStore.getState().setAskAiCardId(cardId)
  }
  const onSuggestLinks = () => {
    if (!aiOk) return
    close()
    void suggestLinks(cardId)
  }

  // 多選聚合動作:右鍵的卡也在 selection 內 + selection ≥2 才顯示
  const selectedIds = useSelectionStore.getState().selectedIds
  const isMultiSelect = selectedIds.size >= 2 && selectedIds.has(cardId)
  const selCount = selectedIds.size

  // 摘要選中卡(把 Toolbar 那段邏輯搬過來)
  const onSummarizeSelection = async () => {
    if (!isMultiSelect || !aiOk) return
    close()
    if (summarizeInFlight) {
      appToast('已有一個 AI 摘要正在進行中', 'info')
      return
    }
    summarizeInFlight = true
    try {
      const placements = useCardStore.getState().placements
      const cardsMap = useCardStore.getState().cards
      const ids = Array.from(selectedIds)
      const sourceCards = ids
        .map((id) => cardsMap.get(id))
        .filter((c): c is NonNullable<typeof c> => !!c)
      if (sourceCards.length < 2) return

      // 算 selection bbox(只用 placement,新卡放在上方 80px)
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
      const placeY = minY - 80 - 220

      const { prompt, truncated } = buildSummaryPrompt(sourceCards)
      // M22:執行中給回饋 — 以前 close() 後毫無動靜,使用者以為沒反應就再點一次
      appToast(
        truncated > 0
          ? `AI 摘要 ${sourceCards.length} 張卡中…(${truncated} 張內容過長已截斷)`
          : `AI 摘要 ${sourceCards.length} 張卡中…`,
        'info',
      )
      const reply = await askAi(prompt)
      spawnAiCard({
        md: reply,
        metadata: { aiSummaryOf: ids },
        sourceCardIds: ids,
        placement: { x: placeX, y: placeY, width: NEW_W, height: 220 },
      })
      appToast('已生成摘要卡', 'success')
    } catch (err) {
      console.error('[ai summary]', err)
      appToast(`摘要失敗:${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      summarizeInFlight = false
    }
  }

  // 匯出選中卡:分「合併(併成一個檔)」與「分別(每卡一個檔)」兩組,對齊多選浮動工具列。
  // PDF = 一個檔 N 頁 → 合併組;PNG = N 張圖打包 → 分別組。
  const onExportSelectionPdf = () =>
    fireExport(` ${selectedIds.size} 張 PDF`, () => exportCardsAsPdf(Array.from(selectedIds)))
  const onExportSelectionPng = () =>
    fireExport(` ${selectedIds.size} 張 PNG`, () => exportCardsAsPng(Array.from(selectedIds)))
  const onExportSelectionSeparate = () =>
    fireExport(
      ` ${selectedIds.size} 個 .md`,
      () => exportSelectedCardsAsSeparateFiles(Array.from(selectedIds)),
    )
  const onExportSelectionMerged = async () => {
    close()
    const md = await appConfirm('要匯出成哪種格式?', {
      title: '匯出格式',
      confirmLabel: 'Markdown (.md)',
      cancelLabel: '純文字 (.txt)',
    })
    const r = await exportCombinedCards(Array.from(selectedIds), md ? 'md' : 'txt')
    if (r.ok) appToast(`已匯出合併檔(${r.count} 卡)`, 'success')
    else if (r.reason && r.reason !== '已取消') appToast(`匯出失敗:${r.reason}`, 'error')
  }

  // 批次染色:套到所有選中卡(多選選單專用)。一次批次 set + 一筆複合 history(M3+M6)
  const onBatchColor = (c: string | null) => {
    const cardStore = useCardStore.getState()
    const entries: MetadataBatchEntry[] = []
    for (const id of selectedIds) {
      const target = cardStore.cards.get(id)
      if (!target) continue
      entries.push({ id, before: { color: target.metadata.color }, after: { color: c } })
    }
    applyMetadataBatch(entries)
    close()
  }

  // 刪除選中 N 卡:走共用 helper(H4+M18),連同連結一筆複合 history,Ctrl+Z 一次整批復原
  const onDeleteSelection = async () => {
    const ids = Array.from(selectedIds)
    close()
    if (!(await appConfirm(`刪除 ${ids.length} 張卡片?`, { title: '刪除卡片', danger: true }))) return
    deleteCards(ids)
    useSelectionStore.getState().clear()
  }

  const onDelete = async () => {
    const firstLine = card.md.split('\n')[0]?.trim() || '(空白卡)'
    const preview = firstLine.length > 30 ? firstLine.slice(0, 30) + '…' : firstLine
    close()
    if (!(await appConfirm(`刪除這張卡片?\n${preview}`, { title: '刪除卡片', danger: true }))) return
    deleteCards([cardId])
  }

  // 視口邊界保護:選單超出右邊或下邊時往內推
  const MENU_W = 240
  const MENU_H = 420
  const safeX = Math.min(x, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(y, window.innerHeight - MENU_H - 8)

  return (
    <div
      ref={ref}
      className="cardbox-context-menu"
      style={{ left: safeX, top: safeY }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 多選聚合操作:選中 ≥2 張卡時優先顯示 */}
      {isMultiSelect ? (
        // === 多選:整份選單只做「選取範圍」操作,不混單卡動作 ===
        // (右鍵空白處也會轉來這裡,若混單卡刪除會誤刪代表卡)
        <>
          <div className="cardbox-context-menu-section-label">
            選中 {selCount} 張卡
          </div>
          <button
            type="button"
            onClick={() => void onSummarizeSelection()}
            disabled={!aiOk}
            title={aiOk ? `用 AI 摘要這 ${selCount} 張卡的共同主題` : aiUnavailableHint()}
            data-ai-button="summarize"
          >
            <span className="icon">✨</span>
            <span className="label">摘要 {selCount} 卡</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <div className="cardbox-context-menu-section-label">合併匯出(併成一個檔)</div>
          <button type="button" onClick={() => void onExportSelectionMerged()}>
            <span className="icon">📄</span>
            <span className="label">合併檔(.md / .txt)</span>
          </button>
          <button type="button" onClick={onExportSelectionPdf}>
            <span className="icon">📕</span>
            <span className="label">PDF({selCount} 頁)</span>
          </button>
          <div className="cardbox-context-menu-section-label">分別匯出(每卡一個檔)</div>
          <button type="button" onClick={onExportSelectionSeparate}>
            <span className="icon">🗂</span>
            <span className="label">.md 資料夾({selCount} 個)</span>
          </button>
          <button type="button" onClick={onExportSelectionPng}>
            <span className="icon">🖼</span>
            <span className="label">PNG({selCount} 張)</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <div className="cardbox-context-menu-section-label">批次染色</div>
          <ColorSwatchRow className="cardbox-context-menu-colors" onPick={onBatchColor} />
          <div className="cardbox-context-menu-divider" />
          <button type="button" className="danger" onClick={() => void onDeleteSelection()}>
            <span className="icon">🗑</span>
            <span className="label">刪除選中 {selCount} 卡</span>
          </button>
        </>
      ) : (
        // === 單卡:完整選單 ===
        <>
          <div className="cardbox-context-menu-section-label">卡片色彩</div>
          <ColorSwatchRow
            className="cardbox-context-menu-colors"
            current={currentColor}
            onPick={onColorClick}
          />
          <div className="cardbox-context-menu-divider" />
          {/* 卡片資訊 — 點開彈出資訊面板(包含標籤、日期、字數、Backlinks) */}
          <button type="button" onClick={onOpenInfo}>
            <span className="icon">📋</span>
            <span className="label">卡片資訊</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" onClick={onDefaultSize}>
            <span className="icon">▭</span>
            <span className="label">Default size</span>
          </button>
          <button type="button" onClick={onFitToContent}>
            <span className="icon">⇲</span>
            <span className="label">Fit to content</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button
            type="button"
            onClick={onAskAi}
            disabled={!aiOk}
            title={aiOk ? '送出問題,把回答存成新卡並連回此卡' : aiUnavailableHint()}
            data-ai-button="ask"
          >
            <span className="icon">✨</span>
            <span className="label">問 AI…</span>
          </button>
          <button
            type="button"
            onClick={onSuggestLinks}
            disabled={!aiOk}
            title={aiOk ? '請 AI 從卡片盒裡找出跟這張卡有關的卡,挑好後以 @ 引用寫進筆記' : aiUnavailableHint()}
            data-ai-button="links"
          >
            <span className="icon">⤷</span>
            <span className="label">分析連結…</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" onClick={onExportMd}>
            <span className="icon">📥</span>
            <span className="label">匯出為 .md</span>
          </button>
          <button type="button" onClick={onExportPng}>
            <span className="icon">🖼</span>
            <span className="label">匯出為 PNG</span>
          </button>
          <button type="button" onClick={onExportPdf}>
            <span className="icon">📄</span>
            <span className="label">匯出為 PDF</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" className="danger" onClick={() => void onDelete()}>
            <span className="icon">🗑</span>
            <span className="label">刪除卡片</span>
            <span className="shortcut">Del</span>
          </button>
        </>
      )}
    </div>
  )
}
