// 新卡預設模板(2026-08-26 多米核准)
//
// 結構固定成上下兩區:上半是自己的子彈筆記,一條虛線隔開,下半是原文(收在 toggle 裡)。
// 為什麼原文區預設「展開」:多米的實際流程是
//   貼原文 → 在原文上畫重點 → 往上用子彈寫成自己的話 → 把原文收起來
// 模板先把 toggle 準備好,原文一開始就貼在裡面,省掉最後「剪下原文、貼進 toggle」
// 那一步(整個流程最花時間也最容易貼歪的一步)。寫完點一下 chevron 收合就結束。
//
// 目前寫死一版;之後若要讓使用者自己改,再搬進設定頁(多米:先用順了再說)。
export const DEFAULT_CARD_TEMPLATE = [
  '# ',
  '',
  '- ',
  '',
  '---',
  '',
  '<details open data-topoi="source">',
  '<summary>原文</summary>',
  '',
  '',
  '',
  '</details>',
].join('\n')

// 只有「主動開一張新卡」才套模板。
// 拖曳選取生出的卡(dragOutCard)、AI 摘要卡、匯入的卡都不套 —— 那些卡的內容
// 一開始就有了,套模板只會多出兩個空區塊要刪。
export function newCardMd(): string {
  return DEFAULT_CARD_TEMPLATE
}
