// GFM table 的純解析(只 parse 行 → cells,不處理 cell 內的 inline mark
// 退化方案的關鍵假設:cell 純文字,要花俏排版打 raw md 自己看)

export type TableAlign = 'left' | 'center' | 'right' | 'default'

export type ParsedTable = {
  header: string[]
  align: TableAlign[]
  rows: string[][]
}

function splitCells(line: string): string[] {
  // 去掉首尾 |,然後 split
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

function parseAlignRow(line: string): TableAlign[] {
  return splitCells(line).map((c) => {
    const left = c.startsWith(':')
    const right = c.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    if (left) return 'left'
    return 'default'
  })
}

export function parseTable(raw: string): ParsedTable | null {
  const lines = raw.split('\n').filter((l) => l.trim().length > 0)
  if (lines.length < 2) return null
  const header = splitCells(lines[0])
  const align = parseAlignRow(lines[1])
  const rows = lines.slice(2).map((l) => {
    const cells = splitCells(l)
    // 對齊欄數,過長截斷,過短補空字串
    while (cells.length < header.length) cells.push('')
    return cells.slice(0, header.length)
  })
  return { header, align, rows }
}
