import type { CardboxElement, NumberedListItemElement } from './types'

// 算第 idx 個 block 是當前 numbered-list-item 群組裡的第幾個(從 1 開始)
// 規則:往前掃連續同 indent 的 numbered-list-item,遇到不同類型 / indent 變小 / paragraph 中斷就停
// 注意:同 indent 之間夾著「更深 indent 的 numbered」算同一群(子清單不重置父序號)
export function computeNumberedIndex(
  blocks: readonly CardboxElement[],
  idx: number,
): number {
  const cur = blocks[idx]
  if (!cur || cur.type !== 'numbered-list-item') return 1
  const myIndent = cur.indent ?? 0
  let n = 1
  for (let i = idx - 1; i >= 0; i--) {
    const b = blocks[i]
    if (b.type !== 'numbered-list-item') break
    const ind = (b as NumberedListItemElement).indent ?? 0
    if (ind < myIndent) break // 遇到更淺 indent → 跳出當前子群組
    if (ind === myIndent) n++
    // ind > myIndent 跳過(內層子清單不影響外層計數)
  }
  return n
}
