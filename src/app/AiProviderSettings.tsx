import { useState } from 'react'
import { VoiceSettingsPanel } from '../voice/VoiceSettingsPanel'
import { useAiSettings } from '../ai/aiSettingsStore'
import { testClaudeConnection, testCodexConnection } from '../ai/cliBridge'
import { OpenAiSettingsPanel } from './OpenAiSettingsPanel'
import { isTauri } from '../persistence/tauriEnv'

// 「AI 供應商」設定分頁(2026-07-02;2026-07-13 改卡片式視覺;2026-07-16 加 codex)。
// 三個選項:claude CLI(桌面版預設,吃 Claude 訂閱)、codex CLI(吃 ChatGPT 訂閱)、
// OpenAI 相容 API(自填 baseUrl + key + model,面板在 OpenAiSettingsPanel.tsx)。
// 兩個 CLI 面板長一樣(裝 → 登入 → 測試),參數化成 CliProviderPanel 共用。
//
// 兩個 CLI 都不寫死模型型號:claude 完全不傳 --model(吃登入帳號的預設),
// codex 的型號選填、留空就不傳 -m。這樣 CLI 升版時自動跟到該系列最新款。

type CliKind = 'claude' | 'codex'

const CLI_INFO: Record<
  CliKind,
  { installCmd: string; loginCmd: string; loginHint: string; test: () => Promise<string> }
> = {
  claude: {
    installCmd: 'npm i -g @anthropic-ai/claude-code',
    loginCmd: 'claude',
    loginHint: '照指示登入你的 Anthropic 帳號(Pro / Max 訂閱或 API 額度)',
    test: testClaudeConnection,
  },
  codex: {
    installCmd: 'npm i -g @openai/codex',
    loginCmd: 'codex login',
    loginHint: '照指示登入你的 ChatGPT 帳號(Plus / Pro 訂閱)',
    test: testCodexConnection,
  },
}

// 卡片式供應商選項,選中用藕荷框(樣式在 theme-apple-settings.css)
function ProviderCard(props: {
  title: string
  subtitle: string
  checked: boolean
  onSelect: () => void
}) {
  return (
    <label className={'cardbox-settings-option' + (props.checked ? ' is-active' : '')}>
      <input type="radio" name="ai-provider" checked={props.checked} onChange={props.onSelect} />
      <span>
        <span className="cardbox-settings-option-title">{props.title}</span>
        <span className="cardbox-settings-option-sub">{props.subtitle}</span>
      </span>
    </label>
  )
}

// claude / codex 共用的 CLI 面板:安裝步驟 + 一鍵複製 + 測試連線
function CliProviderPanel({ kind }: { kind: CliKind }) {
  const info = CLI_INFO[kind]
  const codexModel = useAiSettings((s) => s.codexModel)
  const update = useAiSettings((s) => s.update)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const desktop = isTauri()

  const onTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const reply = await info.test()
      setTestResult(`✅ ${info.loginCmd.split(' ')[0]} 可用,回覆:「${reply.slice(0, 60)}」`)
    } catch (err) {
      setTestResult(`❌ ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setTesting(false)
    }
  }

  const copyCmd = async () => {
    try {
      await navigator.clipboard.writeText(info.installCmd)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard 被禁 / 非安全情境:忽略,使用者仍可手動選取指令
    }
  }

  return (
    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="cardbox-import-hint" style={{ margin: 0 }}>
        呼叫這台電腦上的 <code>{info.loginCmd.split(' ')[0]}</code> 指令,用你已登入的訂閱身分,
        不用另外填 API key。
        {!desktop && <span className="cardbox-settings-error"> (僅桌面版可用,目前是瀏覽器版)</span>}
      </p>

      <div className="cardbox-import-hint" style={{ fontWeight: 600, color: 'var(--ap-text)' }}>
        第一次用要先在這台電腦把它準備好:
      </div>
      <ol className="cardbox-import-hint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
        <li>
          裝 Node.js(<code>nodejs.org</code>)
        </li>
        <li>
          開終端機,貼上這行安裝:
          <div className="cardbox-settings-code">
            <code>{info.installCmd}</code>
            <button type="button" className="cardbox-settings-btn is-small" onClick={() => void copyCmd()}>
              {copied ? '✓ 已複製' : '📋 複製'}
            </button>
          </div>
        </li>
        <li>
          打 <code>{info.loginCmd}</code>,{info.loginHint}
        </li>
        <li>回來按下面「測試連線」確認</li>
      </ol>

      {kind === 'codex' && (
        <label className="cardbox-settings-label">
          模型名稱(選填,留空用 codex 預設)
          <input
            type="text"
            className="cardbox-settings-field"
            value={codexModel}
            placeholder="留空即可;要指定再填,照 OpenAI 文件"
            onChange={(e) => update({ codexModel: e.target.value })}
            spellCheck={false}
          />
        </label>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="cardbox-settings-btn"
          disabled={testing || !desktop}
          onClick={() => void onTest()}
        >
          <span aria-hidden>◎</span>
          {testing ? '測試中…' : '測試連線'}
        </button>
        {!desktop && (
          <span className="cardbox-import-hint cardbox-settings-error">
            瀏覽器版沒有 CLI 可測,請用桌面版
          </span>
        )}
        {testResult && (
          <span className="cardbox-import-hint" style={{ wordBreak: 'break-all' }}>
            {testResult}
          </span>
        )}
      </div>

      <p className="cardbox-import-hint" style={{ margin: 0 }}>
        用的是你自己帳號的額度,藕記不經手你的登入或 key。
      </p>
    </div>
  )
}

export function AiProviderSettings() {
  const provider = useAiSettings((s) => s.provider)
  const update = useAiSettings((s) => s.update)

  return (
    <>
      <h4 style={{ margin: '4px 0 4px' }}>AI 引擎</h4>

      <div style={{ display: 'flex', gap: 10, margin: '8px 0 4px' }}>
        <ProviderCard
          title="Claude Code"
          subtitle="本機 claude CLI(Max / Pro 訂閱)"
          checked={provider === 'claude-cli'}
          onSelect={() => update({ provider: 'claude-cli' })}
        />
        <ProviderCard
          title="Codex"
          subtitle="本機 codex CLI(ChatGPT 訂閱)"
          checked={provider === 'codex-cli'}
          onSelect={() => update({ provider: 'codex-cli' })}
        />
        <ProviderCard
          title="自訂 API"
          subtitle="自填端點,支援 DeepSeek 等"
          checked={provider === 'openai'}
          onSelect={() => update({ provider: 'openai' })}
        />
      </div>

      {provider === 'claude-cli' && <CliProviderPanel kind="claude" />}
      {provider === 'codex-cli' && <CliProviderPanel kind="codex" />}

      {provider === 'openai' && <OpenAiSettingsPanel />}

      <VoiceSettingsPanel />
    </>
  )
}
