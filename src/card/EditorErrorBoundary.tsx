import { Component, type ReactNode } from 'react'

// 包住 CardEditor 用,Slate / mdToSlate 一旦 throw 不會把整棵 React tree 炸掉。
// 沒有這層 boundary 時,卡片進入編輯模式但 markdown 結構讓 Slate normalize 失敗,
// 整個 app 會白屏(只能 F5 救);有這層後只壞單張卡,其它操作不受影響。
type Props = { cardId: string; children: ReactNode }
type State = { error: Error | null }

export class EditorErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: unknown): void {
    console.error('[EditorErrorBoundary]', this.props.cardId, error, info)
  }

  componentDidUpdate(prev: Props): void {
    // 換卡時清掉錯誤狀態(同一張卡的 boundary 不會重新初始化,要手動 reset)
    if (prev.cardId !== this.props.cardId && this.state.error) {
      this.setState({ error: null })
    }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="cardbox-card-body" style={{ color: 'var(--ap-danger)', fontSize: 'var(--fs-small)' }}>
        編輯器無法載入這張卡 — {error.message}
        <br />
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          style={{
            marginTop: 6,
            padding: '4px 8px',
            fontSize: 'var(--fs-caption)',
            border: '1px solid var(--ap-border)',
            background: 'var(--ap-surface)',
            borderRadius: 4,
            cursor: 'pointer',
          }}
        >
          重試
        </button>
      </div>
    )
  }
}
