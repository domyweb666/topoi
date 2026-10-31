import type { CSSProperties, HTMLAttributes } from 'react'

// 問題模組的標頭:左邊「問題」,右邊一條細進度條 + 「n / m」(多米 2026-10-31 第十輪)。
// 預覽(MarkdownView)與編輯中(QuestionSetBlock)畫同一個 DOM,進出編輯位置不跳;
// 編輯中的三格版位裡它同時是第三格的拖桿,handlers 由那邊傳進來,預覽不傳
export function QaHead({
  total,
  done,
  resizing = false,
  grip = false,
  ...rest
}: {
  total: number
  done: number
  resizing?: boolean
  grip?: boolean
} & HTMLAttributes<HTMLDivElement>) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <div className={'cardbox-qa-head' + (resizing ? ' is-resizing' : '')} {...rest}>
      <span>問題</span>
      <span className="cardbox-qa-bar" aria-hidden style={{ '--qa-pct': `${pct}%` } as CSSProperties} />
      <span className="cardbox-qa-count">{`${done} / ${total}`}</span>
      {grip && <span className="cardbox-source-grip" aria-hidden />}
    </div>
  )
}
