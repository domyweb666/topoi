import { useState } from 'react'
import { useAiSettings, DEFAULT_OPENAI_BASE_URL } from '../ai/aiSettingsStore'
import { testOpenAiConnection } from '../ai/openaiBridge'
import { testClaudeConnection, testCodexConnection } from '../ai/cliBridge'
import { isTauri } from '../persistence/tauriEnv'

// 「AI 供應商」設定分頁(2026-07-02;2026-07-13 改卡片式視覺;2026-07-16 加 codex)。
// 三個選項:claude CLI(桌面版預設,吃 Claude 訂閱)、codex CLI(吃 ChatGPT 訂閱)、
// OpenAI 相容 API(自填 baseUrl + key + model,涵蓋 OpenAI / DeepSeek /
// Groq / OpenRouter / 本地 Ollama 等)。
// 兩個 CLI 面板長一樣(裝 → 登入 → 測試),參數化成 CliProviderPanel 共用。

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

// 常見端點速查,點一下自動帶入 baseUrl(model 還是要自己填,各家一直出新款)
const PRESETS: { label: string; baseUrl: string; modelHint: string }[] = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', modelHint: '例:gpt-4o-mini' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', modelHint: '例:deepseek-chat' },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', modelHint: '例:llama-3.3-70b-versatile' },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', modelHint: '例:anthropic/claude-sonnet-4.5' },
  { label: 'Ollama(本機)', baseUrl: 'http://localhost:11434/v1', modelHint: '例:llama3.1(key 隨便填)' },
]

const fieldStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '6px 8px',
  fontSize: 13,
  fontFamily: 'inherit',
  border: '1px solid #d8d8e0',
  borderRadius: 6,
}

// 卡片式供應商選項:選中的用深色粗框凸顯(圖1形式)
const cardBase: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  padding: '12px 14px',
  border: '1.5px solid #e0ded6',
  borderRadius: 10,
  background: '#fbfaf7',
  cursor: 'pointer',
}
const cardActive: React.CSSProperties = { borderColor: '#2a2a33', background: '#fff' }

const codeBox: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  background: '#f4f2ec',
  border: '1px solid #e6e4dd',
  borderRadius: 8,
  padding: '8px 10px',
  marginTop: 6,
}
const codeText: React.CSSProperties = {
  flex: 1,
  overflowX: 'auto',
  whiteSpace: 'nowrap',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12.5,
  color: '#2a2a33',
}
const testBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 16px',
  border: '1px solid #d8d5cc',
  borderRadius: 8,
  background: '#fff',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
}

function ProviderCard(props: {
  title: string
  subtitle: string
  checked: boolean
  onSelect: () => void
}) {
  return (
    <label style={props.checked ? { ...cardBase, ...cardActive } : cardBase}>
      <input
        type="radio"
        name="ai-provider"
        checked={props.checked}
        onChange={props.onSelect}
        style={{ marginTop: 2 }}
      />
      <span>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#2a2a33' }}>
          {props.title}
        </span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--hb-text-muted)', marginTop: 2 }}>
          {props.subtitle}
        </span>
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
        {!desktop && <span style={{ color: '#d9534f' }}> (僅桌面版可用,目前是瀏覽器版)</span>}
      </p>

      <div className="cardbox-import-hint" style={{ fontWeight: 600, color: '#2a2a33' }}>
        第一次用要先在這台電腦把它準備好:
      </div>
      <ol className="cardbox-import-hint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
        <li>
          裝 Node.js(<code>nodejs.org</code>)
        </li>
        <li>
          開終端機,貼上這行安裝:
          <div style={codeBox}>
            <code style={codeText}>{info.installCmd}</code>
            <button type="button" style={{ flex: 'none' }} onClick={() => void copyCmd()}>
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
        <label className="cardbox-import-hint" style={{ display: 'block' }}>
          模型名稱(選填,留空用 codex 預設)
          <input
            type="text"
            style={fieldStyle}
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
          style={testing || !desktop ? { ...testBtn, opacity: 0.5, cursor: 'default' } : testBtn}
          disabled={testing || !desktop}
          onClick={() => void onTest()}
        >
          <span aria-hidden>◎</span>
          {testing ? '測試中…' : '測試連線'}
        </button>
        {!desktop && (
          <span className="cardbox-import-hint" style={{ color: '#d9534f' }}>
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
        用的是你自己帳號的額度,Topoi 不經手你的登入或 key。
      </p>
    </div>
  )
}

export function AiProviderSettings() {
  const provider = useAiSettings((s) => s.provider)
  const baseUrl = useAiSettings((s) => s.openaiBaseUrl)
  const apiKey = useAiSettings((s) => s.openaiApiKey)
  const model = useAiSettings((s) => s.openaiModel)
  const update = useAiSettings((s) => s.update)

  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)

  const modelHint =
    PRESETS.find((p) => p.baseUrl === baseUrl)?.modelHint ?? '各家模型名稱不同,照該廠商文件填'

  const onTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const reply = await testOpenAiConnection()
      setTestResult(`✅ 連線成功,模型回覆:「${reply.slice(0, 60)}」`)
    } catch (err) {
      setTestResult(`❌ ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setTesting(false)
    }
  }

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

      {provider === 'openai' && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={'cardbox-sidebar-tab' + (baseUrl === p.baseUrl ? ' is-active' : '')}
                style={{ flex: 'none', padding: '4px 10px', border: '1px solid #e0e0e8', borderRadius: 6 }}
                onClick={() => update({ openaiBaseUrl: p.baseUrl })}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="cardbox-import-hint" style={{ display: 'block' }}>
            Base URL
            <input
              type="text"
              style={fieldStyle}
              value={baseUrl}
              placeholder={DEFAULT_OPENAI_BASE_URL}
              onChange={(e) => update({ openaiBaseUrl: e.target.value })}
              spellCheck={false}
            />
          </label>

          <label className="cardbox-import-hint" style={{ display: 'block' }}>
            API Key
            <span style={{ display: 'flex', gap: 6 }}>
              <input
                type={showKey ? 'text' : 'password'}
                style={{ ...fieldStyle, flex: 1 }}
                value={apiKey}
                placeholder="sk-…"
                onChange={(e) => update({ openaiApiKey: e.target.value })}
                spellCheck={false}
                autoComplete="off"
              />
              <button type="button" onClick={() => setShowKey((v) => !v)}>
                {showKey ? '隱藏' : '顯示'}
              </button>
            </span>
          </label>

          <label className="cardbox-import-hint" style={{ display: 'block' }}>
            模型名稱({modelHint})
            <input
              type="text"
              style={fieldStyle}
              value={model}
              placeholder="gpt-4o-mini"
              onChange={(e) => update({ openaiModel: e.target.value })}
              spellCheck={false}
            />
          </label>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              style={
                testing || !apiKey.trim() || !model.trim()
                  ? { ...testBtn, opacity: 0.5, cursor: 'default' }
                  : testBtn
              }
              disabled={testing || !apiKey.trim() || !model.trim()}
              onClick={() => void onTest()}
            >
              <span aria-hidden>◎</span>
              {testing ? '測試中…' : '測試連線'}
            </button>
            {testResult && (
              <span className="cardbox-import-hint" style={{ wordBreak: 'break-all' }}>{testResult}</span>
            )}
          </div>

          <p className="cardbox-import-hint">
            Key 以明文存在這台電腦的本機設定 — 能讀你電腦檔案的人或程式就拿得到,
            建議填可隨時撤銷、有額度上限的 key。它不會寫進卡片資料夾,所以不會被雲端同步
            或備份帶走;換電腦要重填。問 AI 時,你的問題與相關卡片內容會送到上面填的端點。
          </p>
        </div>
      )}
    </>
  )
}
