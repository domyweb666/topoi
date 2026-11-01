import { useAiSettings } from '../ai/aiSettingsStore'
import { useVoiceSettings } from './voiceSettings'

// 語音輸入設定(設定 → AI 引擎頁的下半部)。
//
// 為什麼放在 AI 這一頁而不是自己開一頁:轉錄吃的就是同一組 API Key,
// 使用者填 key 的當下順手把語音設定一起看完最省事。
// 揭露「會送到雲端」放在最上面一行 —— 這是本專案唯一會把聲音送出去的地方,
// 不能藏在說明文字裡(2026-10-31 多米核准,見 DECISIONS.md)。

const row: React.CSSProperties = { margin: '10px 0 0' }
const hint: React.CSSProperties = { margin: '4px 0 0' }

export function VoiceSettingsPanel() {
  const hasKey = useAiSettings((s) => s.openaiApiKey.trim().length > 0)
  const { voiceModel, voiceLanguage, voiceVocabulary, voicePolish, update } = useVoiceSettings()

  return (
    <section className="cardbox-settings-group">
      <h4 style={{ margin: '0 0 4px' }}>語音輸入</h4>
      <p className="cardbox-import-hint" style={hint}>
        按卡片工具列上的麥克風開始講,停止後會把錄音送到上面那組 API 端點轉成文字。
        <strong>錄音會離開這台電腦</strong>,只在你主動按下錄音時發生。
        那張卡正在編輯就插在游標處,沒在編輯就接在筆記區最後一行。
        Ctrl+Shift+M 也行:有卡在編輯就進那張,沒有就開一張新卡。
      </p>
      {!hasKey && (
        <p className="cardbox-import-hint cardbox-settings-error" style={hint}>
          還沒填 API Key —— 語音轉文字需要它(即使「問 AI」你是用本機 CLI)。
        </p>
      )}

      <div style={row}>
        <label className="cardbox-settings-label" htmlFor="voice-model">
          轉錄模型
        </label>
        <input
          id="voice-model"
          className="cardbox-settings-field"
          value={voiceModel}
          onChange={(e) => update({ voiceModel: e.target.value })}
          placeholder="whisper-1"
        />
        <p className="cardbox-import-hint" style={hint}>OpenAI 是 whisper-1;自架或其他廠商可能叫別的名字。</p>
      </div>

      <div style={row}>
        <label className="cardbox-settings-label" htmlFor="voice-lang">
          語言
        </label>
        <input
          id="voice-lang"
          className="cardbox-settings-field"
          value={voiceLanguage}
          onChange={(e) => update({ voiceLanguage: e.target.value })}
          placeholder="zh"
        />
        <p className="cardbox-import-hint" style={hint}>指定語言比自動偵測準也快。留空 = 自動偵測。</p>
      </div>

      <div style={row}>
        <label className="cardbox-settings-label" htmlFor="voice-vocab">
          專有名詞表
        </label>
        <textarea
          id="voice-vocab"
          className="cardbox-settings-field"
          value={voiceVocabulary}
          onChange={(e) => update({ voiceVocabulary: e.target.value })}
          placeholder="盧曼, 卡片盒筆記法, 藕記"
        />
        <p className="cardbox-import-hint" style={hint}>人名、書名、品牌寫在這裡,轉錄時會優先採用你的寫法。</p>
      </div>

      <label style={{ ...row, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-body)' }}>
        <input
          type="checkbox"
          checked={voicePolish}
          onChange={(e) => update({ voicePolish: e.target.checked })}
        />
        轉完讓 AI 整理一次(刪贅字、斷句、補標點)
      </label>
      <p className="cardbox-import-hint" style={hint}>
        走你上面選的 AI 引擎,所以用本機 CLI 的話不另外花 API 錢。只做最小修整,
        不改語氣、不加標題;整理失敗會原樣給你逐字稿。
      </p>
    </section>
  )
}
