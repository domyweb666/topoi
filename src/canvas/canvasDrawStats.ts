// HUD 的 draw ms:CanvasLayer 每畫完一幀記一次,InfiniteCanvas 每 500ms 讀一次。
// 2026-11-01 快照管線刪掉時從 snapshotPolicy.ts 搬出來,這是那支檔裡唯一留下的東西。
// EMA 在相機一跳之後會被冷啟動的第一幀拉高,量效能別看這個數字(用 scripts/feel-probes/lod-perf.mjs)
let drawMsEma = 0
const EMA_ALPHA = 0.2

export function noteCanvasDrawMs(ms: number): void {
  drawMsEma = drawMsEma === 0 ? ms : drawMsEma * (1 - EMA_ALPHA) + ms * EMA_ALPHA
}

export function getCanvasDrawMs(): number {
  return drawMsEma
}
