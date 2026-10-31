// 新卡預設模板(2026-08-26 多米核准)
//
// 結構固定成三區:標題、自己的子彈筆記、原文(收在 toggle 裡)。
// 三區之間的分隔線不寫在 markdown 裡(`---` 會被刪掉、也會多佔一行),
// 改由 CSS 畫:H1 底下一條實線、原文區自己是一個有邊框的面板(2026-09-11 多米)。
// 區塊之間也不留空行 —— 這個 parser 逐行解析,空行會變成真的空段落,
// 在畫面上就是子彈跟標題之間莫名多一格。
// 為什麼原文區預設「展開」:多米的實際流程是
//   貼原文 → 在原文上畫重點 → 往上用子彈寫成自己的話 → 把原文收起來
// 模板先把 toggle 準備好,原文一開始就貼在裡面,省掉最後「剪下原文、貼進 toggle」
// 那一步(整個流程最花時間也最容易貼歪的一步)。寫完點一下 chevron 收合就結束。
//
// 目前寫死一版;之後若要讓使用者自己改,再搬進設定頁(多米:先用順了再說)。
export const DEFAULT_CARD_TEMPLATE = [
  '# ',
  '- ',
  '<details open data-topoi="source">',
  '<summary>原文</summary>',
  '',
  '',
  '',
  '</details>',
].join('\n')

// 空白卡片(2026-10-31 多米):只有標題跟內文兩塊,內文是一般段落不是子彈,
// 給「一段話自己成一張卡」的內容用(戒律、引文、一段自己的想法)。
// 不帶原文區,所以不會被當成筆記卡、不套三格版位,也不會被判成草稿。
export const BLANK_CARD_TEMPLATE = ['# ', ''].join('\n')

export function newBlankCardMd(): string {
  return BLANK_CARD_TEMPLATE
}

// 只有「主動開一張新卡」才套模板。
// 拖曳選取生出的卡(dragOutCard)、AI 摘要卡、匯入的卡都不套 —— 那些卡的內容
// 一開始就有了,套模板只會多出兩個空區塊要刪。
export function newCardMd(): string {
  return DEFAULT_CARD_TEMPLATE
}
