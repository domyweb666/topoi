import { useEffect, useRef } from 'react'
import { useCardStore } from '../store/cardStore'
import { pushHistory } from '../history/historyStore'
import { deleteCards } from './deleteCards'
import {
  exportCardsAsPdf,
  exportCardsAsPng,
  exportSingleCardAsMarkdown,
} from '../persistence/export'
import { useCardContextMenu } from './cardContextMenuStore'
import { useCardInfoStore } from './cardInfoStore'
import { useUiStore } from '../store/uiStore'
import { useSelectionStore } from '../store/selectionStore'
import { isAiReady, aiUnavailableHint } from '../ai/askAi'
import { suggestLinks } from '../ai/linkSuggest'
import { appToast } from '../app/dialogStore'
import { ColorSwatchRow } from './ColorSwatchRow'
import { IconAi, IconConnection, IconFit, IconFrame, IconImage, IconInfo, IconTrash } from './icons'
import { IconDoc } from '../app/toolbarIcons'
import { SelectionMenu } from '../app/SelectionMenu'
import { acquireSnapMenuBusy } from '../canvas/snapshotScheduler'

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

  // 多選聚合動作:右鍵的卡也在 selection 內 + selection ≥2 → 整份選單換成 SelectionMenu
  // (跟浮動工具列的「⋯」同一份;右鍵空白處也會轉來這裡,不混單卡動作免得誤刪代表卡)
  const selectedIds = useSelectionStore.getState().selectedIds
  const isMultiSelect = selectedIds.size >= 2 && selectedIds.has(cardId)

  // 不跳確認框:跟白板 Delete 鍵一樣直接刪,toast 有「復原」(2026-10-31 刪除一致化)
  const onDelete = () => {
    close()
    deleteCards([cardId])
  }

  // 視口邊界保護:選單超出右邊或下邊時往內推
  const MENU_W = 240
  const MENU_H = 420
  const safeX = Math.min(x, window.innerWidth - MENU_W - 8)
  const safeY = Math.min(y, window.innerHeight - MENU_H - 8)
  // 展開動畫從游標那個角長出來;被邊緣推回來的就換成靠游標的那個角
  const origin = `${safeY < y ? 'bottom' : 'top'} ${safeX < x ? 'right' : 'left'}`

  return (
    <div
      ref={ref}
      className="cardbox-context-menu"
      style={{ left: safeX, top: safeY, transformOrigin: origin }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 多選聚合操作:選中 ≥2 張卡時優先顯示 */}
      {isMultiSelect ? (
        <SelectionMenu ids={Array.from(selectedIds)} onClose={close} />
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
            <span className="icon"><IconInfo /></span>
            <span className="label">卡片資訊</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" onClick={onDefaultSize}>
            <span className="icon"><IconFrame /></span>
            <span className="label">預設大小</span>
          </button>
          <button type="button" onClick={onFitToContent}>
            <span className="icon"><IconFit /></span>
            <span className="label">貼合內容</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button
            type="button"
            onClick={onAskAi}
            disabled={!aiOk}
            title={aiOk ? '送出問題,把回答存成新卡並連回此卡' : aiUnavailableHint()}
            data-ai-button="ask"
          >
            <span className="icon"><IconAi /></span>
            <span className="label">問 AI…</span>
          </button>
          <button
            type="button"
            onClick={onSuggestLinks}
            disabled={!aiOk}
            title={aiOk ? '請 AI 從卡片盒裡找出跟這張卡有關的卡,挑好後以 @ 引用寫進筆記' : aiUnavailableHint()}
            data-ai-button="links"
          >
            <span className="icon"><IconConnection /></span>
            <span className="label">分析連結…</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" onClick={onExportMd}>
            <span className="icon"><IconDoc /></span>
            <span className="label">匯出為 .md</span>
          </button>
          <button type="button" onClick={onExportPng}>
            <span className="icon"><IconImage /></span>
            <span className="label">匯出為 PNG</span>
          </button>
          <button type="button" onClick={onExportPdf}>
            <span className="icon"><IconDoc /></span>
            <span className="label">匯出為 PDF</span>
          </button>
          <div className="cardbox-context-menu-divider" />
          <button type="button" className="danger" onClick={() => void onDelete()}>
            <span className="icon"><IconTrash /></span>
            <span className="label">刪除卡片</span>
            <span className="shortcut">Del</span>
          </button>
        </>
      )}
    </div>
  )
}
