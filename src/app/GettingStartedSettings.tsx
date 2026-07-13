import { openExternal } from '../card/openExternal'

// 「新手上路」設定分頁(2026-07-06)。
// 給第一次用的人一份操作對照,加上「聯絡作者」卡片(取代舊的 footer 連結)。

const CONTACT_URL = 'https://domyweb.org/tools/topoi/'
const COFFEE_URL = 'https://portaly.cc/domyweb/support'

type Step = { do: string; get: string }
type Group = { title: string; steps: Step[] }

const GROUPS: Group[] = [
  {
    title: '建卡與編輯',
    steps: [
      { do: '在白板空白處按右鍵', get: '開選單,選「新卡片」' },
      { do: '點一下卡片', get: '進入編輯,游標會落在你點的字上' },
      { do: '打字時輸入 # 開頭的字', get: '自動變成 tag' },
      { do: '打 / ', get: '叫出區塊選單(標題、清單、表格…)' },
      { do: '打 [[ ', get: '引用另一張卡片' },
      { do: '按 Esc 或點空白', get: '退出編輯' },
    ],
  },
  {
    title: '移動與縮放',
    steps: [
      { do: '滾輪', get: '縮放,以游標位置為中心' },
      { do: '中鍵拖曳', get: '平移整張白板' },
      { do: '拖卡片工具列', get: '搬動卡片位置' },
      { do: '左鍵拖白板空白處', get: '框選多張卡' },
    ],
  },
  {
    title: '連結與整理',
    steps: [
      { do: '拖卡片工具列的連結鈕到另一張卡', get: '建立兩張卡的連線' },
      { do: '框選多張卡後按 Ctrl+G', get: '把它們框成一個 Section' },
      { do: '選取一段文字,拖左側六點把手到卡外', get: '把那段剪成一張新卡並自動連線' },
    ],
  },
  {
    title: '搜尋與備份',
    steps: [
      { do: 'Ctrl+K', get: '搜尋(全文 / 語意)' },
      { do: 'Ctrl+Z', get: '復原上一步白板操作' },
      { do: '設定 → 資料與備份', get: '把資料夾指到雲端同步資料夾,或匯出備份' },
    ],
  },
]

export function GettingStartedSettings() {
  return (
    <div className="cardbox-guide">
      <p className="cardbox-guide-intro">
        這裡是最常用的操作。完整快捷鍵在「快捷鍵」分頁。
      </p>

      {GROUPS.map((g) => (
        <section key={g.title} className="cardbox-guide-group">
          <h3>{g.title}</h3>
          {g.steps.map((s) => (
            <div key={s.do} className="cardbox-guide-row">
              <span className="cardbox-guide-do">{s.do}</span>
              <span className="cardbox-guide-arrow">→</span>
              <span className="cardbox-guide-get">{s.get}</span>
            </div>
          ))}
        </section>
      ))}

      <section className="cardbox-guide-group">
        <h3>聯絡作者</h3>
        <button
          type="button"
          className="cardbox-contact-card"
          onClick={() => void openExternal(CONTACT_URL)}
        >
          <span className="cardbox-contact-text">
            <span className="cardbox-contact-title">聯絡作者多米</span>
            <span className="cardbox-contact-sub">Topoi 是多米做的。有問題或想回報,來這裡找我。</span>
          </span>
          <span className="cardbox-contact-icon" aria-hidden>
            ↗
          </span>
        </button>
        <button
          type="button"
          className="cardbox-contact-card"
          onClick={() => void openExternal(COFFEE_URL)}
        >
          <span className="cardbox-contact-text">
            <span className="cardbox-contact-title">請多米喝杯咖啡 ☕</span>
            <span className="cardbox-contact-sub">Topoi 免費開發。喜歡的話,請我喝杯咖啡,是我繼續做下去的動力。</span>
          </span>
          <span className="cardbox-contact-icon" aria-hidden>
            ↗
          </span>
        </button>
      </section>
    </div>
  )
}
