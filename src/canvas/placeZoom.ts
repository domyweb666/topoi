// 鳥瞰地名什麼時候出現(2026-12-09 方向 A 第 6 期)。canvas 的地名(placeLabels.ts)跟 DOM 的群組名
// (section/SectionHeader.tsx)共用這一條:地名淡入多少,群組名就淡出多少,同一個名字不會同時出現兩次。
//
// 0.2 以下全亮:跟方向 A 計畫「縮到 20% 以下浮出地名」同一個數字;那時一張 280 寬的卡在螢幕上不到 56px、
// 找路層的標題也快讀不到,要靠地名認路。0.2–0.25 之間跟著縮放淡入,不做成一刀切的門檻:
// 停在交界附近時,名字不會在框上緣與框中央之間來回跳
const FULL_AT = 0.2
const GONE_AT = 0.25

export function placeLabelAlpha(zoom: number): number {
  if (zoom <= FULL_AT) return 1
  if (zoom >= GONE_AT) return 0
  return (GONE_AT - zoom) / (GONE_AT - FULL_AT)
}
