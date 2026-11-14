import { newCardAtCenter } from './newCardAtCenter'
import { useVoiceStore, voiceCardNow } from '../voice/voiceStore'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useHistoryStore, pushHistory } from '../history/historyStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { copyCombinedCards } from '../persistence/combinedExport'
import { appToast } from './dialogStore'
import { failMessage } from './failMessage'
import { ZOOM_STEP, fitAllCardsAnimated, fitSelectionAnimated, zoomAroundCenter, zoomTo } from './canvasNav'

// App 層全域快捷鍵。原本整段住在 App.tsx 的 mount effect 裡,
// 2026-07-11 因 App.tsx 撞 400 行上限原樣搬出來(邏輯零變動)。
// 全部透過 getState() 讀 store,不依賴任何元件 state,所以可以住在純函式裡。

// 從 :hover 抓被滑鼠停留的卡 id(Ctrl+Shift+Enter 沒 editing 時備援)
function hoveredCardId(): string | null {
  if (typeof document === 'undefined') return null
  const el = document.querySelector<HTMLElement>('[data-card]:hover')
  return el?.getAttribute('data-card') ?? null
}

// Ctrl+\ 切換右側 sidebar(階段 6 chunk A3)
// Ctrl+Z / Ctrl+Shift+Z 全域 undo/redo;在編輯器內(contenteditable / input / textarea)讓 Slate 自己處理
// Ctrl+Shift+Enter 摺疊 / 展開「當前編輯卡」(對齊 Heptabase Fold 快捷鍵)
function onKey(e: KeyboardEvent): void {
  // !altKey:歐洲鍵盤 AltGr = Ctrl+Alt,打 \ @ { 這類字元時 ctrlKey 也是 true,
  // 不排除的話「德文鍵盤打反斜線」會被當 Ctrl+\ 吞掉(2026-07-17 Windows 掃描)
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey
  if (mod && e.key === '\\') {
    e.preventDefault()
    useUiStore.getState().toggleSidebar()
    return
  }
  // Ctrl+N:新卡片(2026-11-15)。以前只有工具列和右鍵能建卡,核心動作沒有快捷鍵。
  // 編輯中也收:想到下一張就按,createCardAt 會先收掉目前的編輯。組字中不收(IME 的候選字還沒定)。
  // 設定、匯入、全螢幕開著時不收:卡會建在看不到的地方。
  // 瀏覽器 dev 版的 Ctrl+N 被瀏覽器拿去開新視窗,攔不到;桌面版才有效
  if (mod && !e.shiftKey && !e.isComposing && (e.key === 'n' || e.key === 'N')) {
    const ui = useUiStore.getState()
    if (ui.settingsTab === null && !ui.importOpen && ui.fullscreenCardId === null) {
      e.preventDefault()
      newCardAtCenter()
    }
    return
  }
  // Ctrl+Shift+L:切換右側 AI 助理面板
  if (mod && e.shiftKey && (e.key === 'l' || e.key === 'L')) {
    e.preventDefault()
    useUiStore.getState().toggleAiPanel()
    return
  }
  // Ctrl+Shift+M:語音輸入開 / 關。想到什麼就按下去講,不用先找滑鼠 ——
  // 編輯卡片中就插在游標處,沒在編輯就轉成一張新卡
  if (mod && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
    e.preventDefault()
    const voice = useVoiceStore.getState()
    if (voice.phase === 'recording') void voice.stopAndTranscribe()
    else if (voice.phase === 'idle') void voice.start(voiceCardNow())
    return
  }
  // ?:快捷鍵總表(打字中不觸發,不然編輯器打問號會彈面板)
  if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const tgt = e.target as HTMLElement | null
    if (
      tgt?.isContentEditable ||
      tgt?.tagName === 'INPUT' ||
      tgt?.tagName === 'TEXTAREA'
    ) {
      return
    }
    e.preventDefault()
    const ui = useUiStore.getState()
    // ? = 開/關設定的「快捷鍵」分頁(2026-07-05:快捷鍵表已收編進設定 modal)
    ui.setSettingsTab(ui.settingsTab === 'shortcuts' ? null : 'shortcuts')
    return
  }
  // 縮放快捷鍵(2026-11-01):Ctrl+= / Ctrl+- 以可見白板中心放大縮小一步、Ctrl+0 回 100%,
  // 都走鏡頭動畫。打字中也放行(Figma 一樣容許編輯時縮放,Ctrl+= 在編輯器裡沒別的意思)
  if (mod && (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd')) {
    e.preventDefault()
    zoomAroundCenter(ZOOM_STEP)
    return
  }
  if (mod && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract')) {
    e.preventDefault()
    zoomAroundCenter(1 / ZOOM_STEP)
    return
  }
  if (mod && !e.shiftKey && (e.key === '0' || e.code === 'Numpad0')) {
    e.preventDefault()
    zoomTo(1)
    return
  }
  // Shift+1 整板塞進視口、Shift+2 選取範圍塞進視口(沒選取就整板)。打字中是在打 ! 跟 @,不接
  if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
    const tgt = e.target as HTMLElement | null
    if (tgt?.isContentEditable || tgt?.tagName === 'INPUT' || tgt?.tagName === 'TEXTAREA') return
    e.preventDefault()
    if (e.code === 'Digit1' || !fitSelectionAnimated()) fitAllCardsAnimated()
    return
  }
  // Ctrl+Enter:全螢幕 / 退出全螢幕(對齊 Heptabase「Open in new tab」)
  if (mod && !e.shiftKey && e.key === 'Enter') {
    const fs = useUiStore.getState().fullscreenCardId
    if (fs) {
      e.preventDefault()
      useUiStore.getState().setFullscreenCardId(null)
      return
    }
    const editingId = useEditingStore.getState().editingCardId
    const targetId = editingId ?? hoveredCardId()
    if (!targetId) return
    e.preventDefault()
    useUiStore.getState().setFullscreenCardId(targetId)
    return
  }
  if (mod && e.shiftKey && e.key === 'Enter') {
    const editingId = useEditingStore.getState().editingCardId
    const targetId = editingId ?? hoveredCardId()
    if (!targetId) return
    e.preventDefault()
    const p = useCardStore.getState().placements.get(targetId)
    if (!p) return
    const next = !(p.collapsed === true)
    useCardStore.getState().setCollapsed(targetId, next)
    // 摺疊時退出編輯避免內容被遮
    if (next && editingId === targetId) {
      useEditingStore.getState().setEditing(null)
    }
    pushHistory({ kind: 'setCollapsed', id: targetId, from: !next, to: next })
    return
  }
  if (mod && (e.key === 'z' || e.key === 'Z')) {
    const tgt = e.target as HTMLElement | null
    if (
      tgt?.isContentEditable ||
      tgt?.tagName === 'INPUT' ||
      tgt?.tagName === 'TEXTAREA'
    ) {
      return
    }
    e.preventDefault()
    if (e.shiftKey) useHistoryStore.getState().redo()
    else useHistoryStore.getState().undo()
    return
  }
  // Ctrl+C:有選取卡片(不在編輯、也沒圈到文字)時,複製合併內容到剪貼簿。
  // 跟多選工具列的「複製合併內容」同一條路:只取標題 + 子彈筆記,原文區剝掉
  // (多米 2026-09-11:框選複製只要自己的筆記,不要原文)。
  // 圈到文字時讓瀏覽器走原生複製,不然預覽卡裡選字 Ctrl+C 會變成複製整張卡。
  if (mod && !e.shiftKey && (e.key === 'c' || e.key === 'C')) {
    const tgt = e.target as HTMLElement | null
    if (
      tgt?.isContentEditable ||
      tgt?.tagName === 'INPUT' ||
      tgt?.tagName === 'TEXTAREA'
    ) {
      return
    }
    if (useEditingStore.getState().editingCardId !== null) return
    if ((window.getSelection()?.toString() ?? '') !== '') return
    const ids = Array.from(useSelectionStore.getState().selectedIds)
    if (ids.length === 0) return
    e.preventDefault()
    void copyCombinedCards(ids).then((r) => {
      if (r.ok) appToast(`已複製 ${r.count} 張卡的筆記(不含原文區)`, 'success')
      else if (r.reason) appToast(failMessage('複製', r.reason), 'error')
    })
    return
  }
  if (mod && (e.key === 'y' || e.key === 'Y')) {
    const tgt = e.target as HTMLElement | null
    if (
      tgt?.isContentEditable ||
      tgt?.tagName === 'INPUT' ||
      tgt?.tagName === 'TEXTAREA'
    ) {
      return
    }
    e.preventDefault()
    useHistoryStore.getState().redo()
  }
}

export function installAppHotkeys(): () => void {
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
