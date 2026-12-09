import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'

// 三格版位的卡高算法:編輯中(useEditorAutoFit)與預覽(SplitCardBody)共用。
// 放在這裡不放 editor/ 底下:預覽在主程式包,import editor/ 會把 Slate 一起拉進來
// (CardEditor 是 lazy load 的)。
//
// 卡高 = 工具列 + 標題格 + 第二格 + 第三格(2026-11-01 多米:區塊二、區塊三是分開的,
// 拉中間是拉區塊二、拉下緣是拉區塊三,一格變大不擠另一格,卡片跟著長高):
//  - 第二格:拖過中間那條就用拖出來的高(metadata.notesPaneH);沒拖過照筆記內容高,
//    但最多 NOTES_AUTO_MAX_H,再長就在格子裡捲,卡片不會一路長下去
//  - 第三格:metadata.sourcePaneH(沒有就全域預設);收合時只剩那條標題列
const SPLIT_NOTES_PAD = 24 // 筆記格上下內距
export const SPLIT_COLLAPSED_SRC = 39 // 原文收合後只剩標題列(量不到時的退路,= App.css --split-collapsed-h)
export const NOTES_MIN_H = 44
export const NOTES_AUTO_MAX_H = 480
export const NOTES_MAX_H = 4000

// 第二格拖出來的高度。存在 metadata 的擴充欄(CardMetadata 的 index signature),
// 讀的時候自己檢查型別;沒拖過回 null,由內容決定
export function notesPaneHeightOf(cardId: string): number | null {
  const v = useCardStore.getState().cards.get(cardId)?.metadata.notesPaneH
  return typeof v === 'number' && v > 0 ? v : null
}

// 原文格的高度:這張卡自己拖出來的值優先,沒有就用全域預設(跟 CSS 的
// `--cb-source-h` 讀法一致:卡片 inline 變數蓋過 :root 的)
export function sourcePaneHeightOf(cardId: string): number {
  const own = useCardStore.getState().cards.get(cardId)?.metadata.sourcePaneH
  return typeof own === 'number' && own > 0 ? own : useUiStore.getState().sourcePaneH
}

// 量到的三個數字(標題格高、筆記內容高、收合時第三格那條的高)→ 三格加起來的高,不含工具列
export function splitCardHeight(
  cardId: string,
  m: { titleH: number; notesH: number; plain: boolean; collapsedBarH: number | null },
): number {
  // 標題帶卡(is-split-plain)沒有第三格:標題格 + 內文就是全部,照內容長高
  if (m.plain) return m.titleH + m.notesH + SPLIT_NOTES_PAD
  const notesBox =
    notesPaneHeightOf(cardId) ??
    Math.max(NOTES_MIN_H, Math.min(NOTES_AUTO_MAX_H, m.notesH + SPLIT_NOTES_PAD))
  if (m.collapsedBarH !== null) return m.titleH + notesBox + m.collapsedBarH
  return m.titleH + notesBox + sourcePaneHeightOf(cardId)
}

// 一串頂層區塊從第一塊頂到最後一塊底的高度。offsetTop 不受捲動影響,頭尾相減就是內容高
// (兩端的 margin 用內距常數一起涵蓋)
export function blocksSpan(els: HTMLElement[]): number {
  if (els.length === 0) return 0
  const first = els[0]
  const last = els[els.length - 1]
  return last.offsetTop + last.offsetHeight - first.offsetTop
}

// 卡片裡內文以外佔掉的高:上面的工具列 + 下面的頁腳(CardFooter,有標籤或連結才有,2026-12-09)。
// 三條自動貼合高度的路(預覽 usePreviewAutoFit、編輯中 useEditorAutoFit、雙擊下緣 resetToAutoHeight)
// 都是「這個 + 內文自然高」;頁腳要量真的 DOM,沒有那一列就是 0,沒標籤沒連結的卡不會長高
export function cardChromeH(cardEl: Element | null | undefined): number {
  if (!cardEl) return 0
  const toolbar = cardEl.querySelector<HTMLElement>(':scope > .cardbox-card-toolbar')?.offsetHeight ?? 0
  const foot = cardEl.querySelector<HTMLElement>(':scope > .cardbox-card-foot')?.offsetHeight ?? 0
  return toolbar + foot
}
