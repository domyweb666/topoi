import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { useLinkStore } from '../link/linkStore'
import { STALE_MS } from '../app/timeMachine'
import { setCoachComposing, useCoachStore } from './coachStore'

// 什麼時候出哪個提示。每個訂閱只比一兩個數字,而且先看「看過沒」,看過就什麼都不做;
// 不退訂,設定頁按「重新顯示操作提示」之後才接得回來。
// 這裡只叫 offer / markSeen,能不能出現由 coachStore 把關。

// 使用者自己建到第幾張卡才提示拉連線(歡迎卡不算)
export const LINK_HINT_AFTER_CARDS = 5
// 卡片數到多少,語意搜尋才派得上用場
export const SEMANTIC_MIN_CARDS = 30
// 啟動後多久才看要不要提示時光機:讓畫面先定下來
const TIMEMACHINE_DELAY_MS = 3000

const MADE_KEY = 'cardbox.coach.v1.made'

function readMade(): number {
  try {
    const n = Number(window.localStorage.getItem(MADE_KEY))
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}
function writeMade(n: number): void {
  try {
    window.localStorage.setItem(MADE_KEY, String(n))
  } catch {
    // 寫不進去就只算這次啟動的
  }
}

function hasStaleCard(now = Date.now()): boolean {
  const { cards, placements } = useCardStore.getState()
  for (const c of cards.values()) {
    if (placements.has(c.id) && now - c.updatedAt >= STALE_MS) return true
  }
  return false
}

// 在資料載完之後呼叫一次(App.tsx)。回傳拆除函式
export function installCoachTriggers(): () => void {
  const coach = () => useCoachStore.getState()
  let made = readMade()

  // 數量門檻只認「跨過的那一刻」:啟動時就超過的人是升級上來的老使用者,不提示
  if (useCardStore.getState().cards.size >= SEMANTIC_MIN_CARDS) coach().markSeen('search.semantic')

  // 建卡計數。只認一次多一張:匯入、貼上一疊、復原一批都不算「自己建的第 N 張」
  const unsubCards = useCardStore.subscribe((s, prev) => {
    if (s.cards === prev.cards || coach().isSeen('link.drag')) return
    if (s.cards.size - prev.cards.size === 1) {
      made += 1
      writeMade(made)
    }
  })

  // 拉過連線就是會了(打 [[ 引用也會多一條連線,一樣當作知道卡片可以相連)
  const unsubLinks = useLinkStore.subscribe((s, prev) => {
    if (s.links === prev.links || coach().isSeen('link.drag')) return
    if (s.links.size - prev.links.size === 1) coach().markSeen('link.drag')
  })

  const unsubEditing = useEditingStore.subscribe((s, prev) => {
    if (s.editingCardId === prev.editingCardId) return
    // 開始編輯:提示讓路
    if (s.editingCardId !== null) {
      coach().dismiss()
      return
    }
    // 退出編輯:自己建到第 N 張卡了,照亮「這張卡」的連線鈕
    if (prev.editingCardId !== null && made >= LINK_HINT_AFTER_CARDS) {
      coach().offer('link.drag', `[data-card="${CSS.escape(prev.editingCardId)}"]`)
    }
  })

  const unsubUi = useUiStore.subscribe((s, prev) => {
    if (s.aiPanelOpen && !prev.aiPanelOpen) coach().offer('ai.privacy')
  })

  // 開搜尋 = 焦點進搜尋框(點擊或 Ctrl+K 都走這裡)
  const onFocusIn = (e: FocusEvent) => {
    if (coach().isSeen('search.semantic')) return
    const t = e.target
    if (!(t instanceof Element) || !t.matches('.cardbox-searchbar input')) return
    if (useCardStore.getState().cards.size >= SEMANTIC_MIN_CARDS) coach().offer('search.semantic')
  }

  // 自己按過被提示的那顆鈕 = 已經會了,之後不用再提示
  const onPointerDown = (e: PointerEvent) => {
    const t = e.target
    if (!(t instanceof Element)) return
    const id = t.closest('[data-coach]')?.getAttribute('data-coach')
    if (id) coach().markSeen(id)
  }

  const onCompStart = () => setCoachComposing(true)
  const onCompEnd = () => setCoachComposing(false)

  const timer = window.setTimeout(() => {
    if (!coach().isSeen('timemachine.try') && hasStaleCard()) coach().offer('timemachine.try')
  }, TIMEMACHINE_DELAY_MS)

  document.addEventListener('focusin', onFocusIn)
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('compositionstart', onCompStart, true)
  window.addEventListener('compositionend', onCompEnd, true)

  return () => {
    unsubCards()
    unsubLinks()
    unsubEditing()
    unsubUi()
    window.clearTimeout(timer)
    document.removeEventListener('focusin', onFocusIn)
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('compositionstart', onCompStart, true)
    window.removeEventListener('compositionend', onCompEnd, true)
    setCoachComposing(false)
  }
}
