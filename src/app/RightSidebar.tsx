import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { RightPanelSwitch } from './RightPanelSwitch'
import { INFO_SIDEBAR_W, useUiStore } from '../store/uiStore'
import { useDialogStore } from './dialogStore'
import { useCardTagPickerStore } from '../card/cardTagPickerStore'
import { jumpToCard as flyToCard, nudgeCardOutOfPanel } from './canvasNav'
import { InfoHeader } from '../card/info/InfoHeader'
import { LinkSections } from '../card/info/LinkSections'
import { NearbySection } from '../card/info/NearbySection'
import { SimilarSection } from '../card/info/SimilarSection'
import { Mascot } from '../mascot/Mascot'

// 右側卡片資訊側欄(2026-12-09 第 2 期改版)
//
// 以前是浮在白板上的框,裡面再分「反向連結 / 連出去 / 標籤」三個分頁,一次只看一種。
// 現在貼齊右邊,一欄往下捲:標題與標籤 → 被這些卡連到 → 連出去 → 附近的卡 → 意思相近。
// 白板不縮(畫布在 src/canvas/ 鋪滿全螢幕,不動它);改成飛到卡片時把側欄扣掉,
// 卡會停在側欄左邊的可見區中央(canvasNav.visibleRect),跟 AI 助理的做法一樣。
//
// 顯示哪張卡:正在編輯的 → 只選了一張的 → 最後看過的那張。
// 最後那一層是為了點白板空白處退出編輯時,側欄不要一下變空白。

function useShownCardId(): string | null {
  const editingId = useEditingStore((s) => s.editingCardId)
  const selectedOne = useSelectionStore((s) =>
    s.selectedIds.size === 1 ? (s.selectedIds.values().next().value ?? null) : null,
  )
  const live = editingId ?? selectedOne
  const [last, setLast] = useState<string | null>(live)
  // 官方的「render 時順手更新 state」寫法,不走 effect,換卡那一幀就對
  if (live && live !== last) setLast(live)
  const exists = useCardStore((s) => (last ? s.cards.has(last) : false))
  return exists ? last : null
}

export function RightSidebar() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const setOpen = useUiStore((s) => s.setSidebarOpen)
  const cardId = useShownCardId()

  // Esc 關閉
  useEffect(() => {
    if (!sidebarOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // confirm 開著時 Esc 只關 confirm,不連同資訊面板一起關(M25)
      if (useDialogStore.getState().confirms.length > 0) return
      // 設定視窗蓋在上面時,Esc 是給它(或它上面的同意框)的
      if (useUiStore.getState().settingsTab !== null) return
      // 正在編輯卡片時 Esc 是「退出編輯」,標籤選單開著時是關選單,都不該順便把側欄關掉。
      // 側欄改成貼邊常駐之後,邊寫邊看是常態,按 Esc 收掉它反而礙事
      if (useEditingStore.getState().editingCardId) return
      if (useCardTagPickerStore.getState().cardId) return
      e.preventDefault()
      setOpen(false)
    }
    // capture:編輯器自己的 Esc 會先把 editingCardId 清掉,bubble 階段再看就分不出來了
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [sidebarOpen, setOpen])

  // 打開的那一下,正在看的卡要是被側欄蓋住,白板往左讓出來。只在打開時做:
  // 開著換卡走 jumpToCard,它本來就會把卡放到側欄左邊的可見區中央
  const cardIdRef = useRef(cardId)
  useLayoutEffect(() => {
    cardIdRef.current = cardId
  })
  useEffect(() => {
    if (sidebarOpen && cardIdRef.current) nudgeCardOutOfPanel(cardIdRef.current)
  }, [sidebarOpen])

  // 舊呼叫端 setSidebarTab('backlinks') 之類:以前是切分頁,現在捲到那一區。
  // 記住處理過的號碼:換卡時不要又捲一次(換卡是常態,標題該留在最上面)
  const scrollSeq = useUiStore((s) => s.sidebarScrollSeq)
  const handledSeq = useRef(scrollSeq)
  useEffect(() => {
    if (!sidebarOpen || scrollSeq === handledSeq.current) return
    const tab = useUiStore.getState().sidebarTab
    const el = document.querySelector<HTMLElement>(`.cardbox-info-body [data-info-section="${tab}"]`)
    if (!el) return
    handledSeq.current = scrollSeq
    el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [sidebarOpen, scrollSeq, cardId])

  if (!sidebarOpen) return null

  return (
    <aside
      className="cardbox-sidebar cardbox-info-dock"
      style={{ width: INFO_SIDEBAR_W }}
      aria-label="卡片資訊"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="cardbox-sidebar-header cardbox-info-dock-header">
        <RightPanelSwitch active="info" />
        <span className="cardbox-rpanel-spacer" />
        <button
          type="button"
          className="cardbox-sidebar-close"
          onClick={() => setOpen(false)}
          title="關閉 (Esc / Ctrl+\\)"
          aria-label="關閉側欄"
        >
          ×
        </button>
      </header>
      {cardId ? (
        <InfoColumn key={cardId} cardId={cardId} />
      ) : (
        <div className="cardbox-sidebar-empty cardbox-empty-illus cardbox-info-none">
          <Mascot action="shrug" size={120} />
          <p>點一張卡片,這裡會列出它連到誰、誰連到它、白板上的鄰居,還有意思相近的卡。</p>
        </div>
      )}
    </aside>
  )
}

// 飛到可見白板中心 + 進編輯(canvasNav.jumpToCard,各入口同一條路)。
// 進編輯後側欄就換成那張卡,沿著連結一路點下去
function openCard(id: string): void {
  if (!useCardStore.getState().placements.has(id)) return
  flyToCard(id, false)
}

function InfoColumn({ cardId }: { cardId: string }) {
  const card = useCardStore((s) => s.cards.get(cardId))
  if (!card) return null
  return (
    <div className="cardbox-sidebar-body cardbox-info-body">
      <InfoHeader card={card} onOpen={openCard} />
      <LinkSections cardId={cardId} onOpen={openCard} />
      <NearbySection cardId={cardId} onOpen={openCard} />
      <SimilarSection cardId={cardId} onOpen={openCard} />
    </div>
  )
}
