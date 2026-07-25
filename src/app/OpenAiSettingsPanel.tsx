import { useState } from 'react'
import { useAiSettings, DEFAULT_OPENAI_BASE_URL } from '../ai/aiSettingsStore'
import { testOpenAiConnection } from '../ai/openaiBridge'
import { fetchModelList } from '../ai/modelList'
import { fieldStyle, testBtn, disabledBtn } from './aiSettingsStyles'

// 「自訂 API」面板:OpenAI 相容端點的 baseUrl + key + 模型名稱。
// 2026-07-26 由 AiProviderSettings.tsx 拆出(主檔逼近 400 行上限,見 CLAUDE.md §2.1),
// 同批加上「抓取模型清單」—— 型號半年換一輪,寫死或憑記憶填都會過時,
// 直接打端點的 GET /models 拿現行清單讓使用者挑(見 modelList.ts)。

// 常見端點速查,點一下自動帶入 baseUrl。這裡不再列範例型號:
// 型號會過時,要知道有哪些就按「抓取模型清單」問端點本人。
const PRESETS: { label: string; baseUrl: string; note?: string }[] = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { label: 'Ollama(本機)', baseUrl: 'http://localhost:11434/v1', note: 'key 隨便填' },
]

const chipBox: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  maxHeight: 150,
  overflowY: 'auto',
  padding: 8,
  border: '1px solid #e6e4dd',
  borderRadius: 8,
  background: '#faf9f5',
}
const chip: React.CSSProperties = {
  flex: 'none',
  padding: '3px 9px',
  border: '1px solid #e0e0e8',
  borderRadius: 6,
  background: '#fff',
  cursor: 'pointer',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
}
const chipActive: React.CSSProperties = { ...chip, borderColor: '#2a2a33', fontWeight: 600 }

// 模型清單區塊:按鈕 + 抓到的清單。抓失敗只顯示訊息,不擋手填那條路。
function ModelPicker({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const [loading, setLoading] = useState(false)
  const [models, setModels] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onFetch = async () => {
    setLoading(true)
    setError(null)
    try {
      setModels(await fetchModelList())
    } catch (err) {
      setModels(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          style={loading ? disabledBtn : testBtn}
          disabled={loading}
          onClick={() => void onFetch()}
        >
          <span aria-hidden>⤓</span>
          {loading ? '抓取中…' : '抓取模型清單'}
        </button>
        {models && (
          <span className="cardbox-import-hint">
            端點目前提供 {models.length} 個模型,點一下帶入
          </span>
        )}
        {error && (
          <span className="cardbox-import-hint" style={{ wordBreak: 'break-all' }}>
            ❌ {error}
          </span>
        )}
      </div>

      {models && (
        <div style={chipBox}>
          {models.map((id) => (
            <button
              key={id}
              type="button"
              style={id === current ? chipActive : chip}
              onClick={() => onPick(id)}
            >
              {id}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

export function OpenAiSettingsPanel() {
  const baseUrl = useAiSettings((s) => s.openaiBaseUrl)
  const apiKey = useAiSettings((s) => s.openaiApiKey)
  const model = useAiSettings((s) => s.openaiModel)
  const update = useAiSettings((s) => s.update)

  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)

  const presetNote = PRESETS.find((p) => p.baseUrl === baseUrl)?.note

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
        API Key{presetNote && `(${presetNote})`}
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
        模型名稱(各家不同,可以直接抓端點現行清單)
        <input
          type="text"
          style={fieldStyle}
          value={model}
          placeholder="照廠商文件填,或按下面「抓取模型清單」"
          onChange={(e) => update({ openaiModel: e.target.value })}
          spellCheck={false}
        />
      </label>

      <ModelPicker current={model} onPick={(id) => update({ openaiModel: id })} />

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          style={testing || !apiKey.trim() || !model.trim() ? disabledBtn : testBtn}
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
  )
}
