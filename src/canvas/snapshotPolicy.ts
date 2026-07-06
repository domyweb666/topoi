// 快照政策(2026-07-06):決定「到底要不要烤快照 / 什麼時候烤」。
//
// 背景:快照(把卡片 DOM 烤成點陣圖)只在中景 zoom 0.2-0.5 才會被畫出來,
// 而且烤圖需要卡片是「真 DOM」—— 只有高 zoom 才有 DOM。矛盾點:FPS 會掉是在
// 低 zoom(一堆卡即時畫),那時卡片不是 DOM,想烤也烤不了。所以:
//   - 開關(要不要烤)用「卡片數」:少 → 即時畫(drawCardContent)就夠,零 lag;
//     多 → 值得在高 zoom 先烤起來備用。卡片數在任何倍率都算得出來,可預判。
//   - FPS / draw-ms 只當儀表板(HUD)給人看、好調門檻,不當觸發器。
//
// A(zoom 閘門):高 zoom(> SNAPSHOT_ZOOM_MAX)一律不烤 —— 那倍率本來就不顯示快照,
//   烤了純浪費、還害編輯 / 加 tag 卡。等 zoom 降到接近中景才開始烤,備妥給再縮小用。
// B(卡片數閘門):卡片數 < SNAPSHOT_MIN_CARDS 一律不烤,即時畫。多米桌面幾十張 → 永不烤。

// 卡片數超過這個才啟用快照;以下一律即時畫。
export const SNAPSHOT_MIN_CARDS = 300
// zoom 高於這個不烤(接近中景才開始備快照)
export const SNAPSHOT_ZOOM_MAX = 0.8

let cardCount = 0
let drawMsEma = 0
const EMA_ALPHA = 0.2

export function recordCardCount(n: number): void {
  cardCount = n
}

export function noteCanvasDrawMs(ms: number): void {
  drawMsEma = drawMsEma === 0 ? ms : drawMsEma * (1 - EMA_ALPHA) + ms * EMA_ALPHA
}

// 現在該不該烤快照(不含 zoom 判斷,zoom 由呼叫端各自把關)
export function snapshotsWanted(): boolean {
  return cardCount >= SNAPSHOT_MIN_CARDS
}

// HUD 用:近期 canvas 繪製一幀的耗時(ms)EMA
export function getCanvasDrawMs(): number {
  return drawMsEma
}

export function getCardCount(): number {
  return cardCount
}
