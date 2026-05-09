import { useMemo } from 'react'
import { parseTable, type TableAlign } from './markdown'

// 只讀 GFM table 渲染。編輯由 CardEditor 內 void block 雙擊切 textarea 處理(B3 退化方案)。

const ALIGN_TO_STYLE: Record<TableAlign, React.CSSProperties> = {
  left: { textAlign: 'left' },
  center: { textAlign: 'center' },
  right: { textAlign: 'right' },
  default: {},
}

export function TableView({ raw }: { raw: string }) {
  const parsed = useMemo(() => parseTable(raw), [raw])
  if (!parsed) {
    // 解析失敗 → 顯示原始文字當 fallback,使用者至少看得到資料
    return <pre className="cardbox-table-fallback">{raw}</pre>
  }
  const { header, align, rows } = parsed
  return (
    <table className="cardbox-table">
      <thead>
        <tr>
          {header.map((h, i) => (
            <th key={i} style={ALIGN_TO_STYLE[align[i] ?? 'default']}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} style={ALIGN_TO_STYLE[align[j] ?? 'default']}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
