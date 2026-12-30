import { openExternal } from '../card/openExternal'
import { ILLUSTRATIONS } from '../assets/illustrations'
import { useThemeStore } from './themeStore'
import { useUiStore } from '../store/uiStore'
import { appToast } from './dialogStore'
import { useCoachStore } from '../coach/coachStore'

// 「新手上路」設定分頁(2026-07-06)。
// 給第一次用的人一份操作對照,加上「聯絡作者」卡片(取代舊的 footer 連結)。
// 2026-10-29:最上面加「藕記想解決的三件事」插圖卡,先講為什麼,再講怎麼按。

const SITE_URL = 'https://domyweb.org/tools/topoi/'
const COFFEE_URL = 'https://portaly.cc/domyweb/support'

type Step = { do: string; get: string }
type Group = { title: string; steps: Step[] }

const GROUPS: Group[] = [
  {
    title: '建卡與編輯',
    steps: [
      { do: '按工具列的「新卡片」', get: '在畫面中央建一張卡' },
      { do: '在白板空白處按右鍵', get: '在你點的位置建卡' },
      { do: '點一下卡片', get: '進入編輯,游標會落在你點的字上' },
      { do: '打字時輸入 # 開頭的字', get: '自動變成標籤' },
      { do: '打 / ', get: '叫出區塊選單(標題、清單、表格…)' },
      { do: '打 [[ ', get: '引用另一張卡片' },
      { do: '按 Esc 或點空白', get: '退出編輯' },
    ],
  },
  {
    title: '移動與縮放',
    steps: [
      { do: '滾輪', get: '縮放,以游標位置為中心' },
      { do: '中鍵拖曳,或按住空白鍵拖曳', get: '平移整張白板' },
      { do: 'Ctrl+= / Ctrl+-、Ctrl+0', get: '放大縮小一步、回到 100%' },
      { do: '拖卡片工具列', get: '搬動卡片位置' },
      { do: '左鍵拖白板空白處', get: '框選多張卡' },
      { do: '選取卡片後按方向鍵', get: '微移,Shift 一次一格點陣' },
      { do: '沒選取時按方向鍵', get: '平移白板,Shift 一次三分之一視口' },
      { do: '按 Ctrl + 方向鍵', get: '跳到那個方向最近的卡' },
    ],
  },
  {
    title: '連線與整理',
    steps: [
      { do: '拖卡片工具列的連線鈕到另一張卡', get: '建立兩張卡的連線' },
      { do: '框選多張卡後按 Ctrl+G', get: '把它們框成一個群組' },
      { do: '選取一段文字,拖左側六點把手到卡外', get: '把那段剪成一張新卡並自動連線' },
    ],
  },
  {
    title: '搜尋與備份',
    steps: [
      { do: 'Ctrl+K', get: '搜尋(全文 / 語意)' },
      { do: '按工具列的「時光機」', get: '隨機翻出一張很久沒動過的舊卡' },
      { do: 'Ctrl+Z', get: '復原上一步白板操作' },
      { do: '設定 → 資料與備份', get: '打開同步資料夾,幾台電腦輪流用;或匯出備份' },
    ],
  },
]

// 藕記想解決的三件事(對應 CLAUDE.md §6 的三大原罪,用使用者聽得懂的話講)
const WHY = [
  {
    img: ILLUSTRATIONS.sinSpace,
    imgDark: ILLUSTRATIONS.sinSpaceDark,
    title: '記得它在哪',
    body: '所有卡片在同一張白板上有固定位置,像實體桌面,你的眼睛會記得。',
  },
  {
    img: ILLUSTRATIONS.sinSerendipity,
    imgDark: ILLUSTRATIONS.sinSerendipityDark,
    title: '順手翻到舊卡',
    body: '時光機和附近的卡,讓你在找東西時偶然遇到早就忘了的想法。',
  },
  {
    img: ILLUSTRATIONS.sinLinks,
    imgDark: ILLUSTRATIONS.sinLinksDark,
    title: '連起意思相近的卡',
    body: '語意搜尋找得到用詞不同、意思相通的卡,跨領域的連結就從這裡來。',
  },
]

export function GettingStartedSettings() {
  const dark = useThemeStore((s) => s.resolved) === 'dark'
  return (
    <div className="cardbox-guide">
      <section className="cardbox-guide-why" aria-label="藕記想解決的三件事">
        {WHY.map((w) => (
          <figure key={w.title} className="cardbox-guide-why-card">
            <img src={dark ? w.imgDark : w.img} alt="" width={160} height={160} />
            <figcaption>
              <strong>{w.title}</strong>
              <span>{w.body}</span>
            </figcaption>
          </figure>
        ))}
      </section>

      <p className="cardbox-guide-intro">
        下面是最常用的操作。完整快捷鍵在「快捷鍵」分頁。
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
        <h3>操作提示</h3>
        <div className="cardbox-guide-coach-row">
          <span>用到某個功能時,旁邊會跳一次說明。關掉過的可以從這裡重新打開。</span>
          <button
            type="button"
            className="ui-btn"
            onClick={() => {
              useCoachStore.getState().resetAll()
              appToast('操作提示已重新打開', 'success')
            }}
          >
            重新顯示操作提示
          </button>
        </div>
      </section>

      <section className="cardbox-guide-group">
        <h3>聯絡作者</h3>
        <button
          type="button"
          className="cardbox-contact-card"
          onClick={() => useUiStore.getState().setSettingsTab('support')}
        >
          <span className="cardbox-contact-text">
            <span className="cardbox-contact-title">有話直接跟多米說</span>
            <span className="cardbox-contact-sub">哪裡壞了、哪裡看不懂、想要什麼功能，寫在「支援對話」。</span>
          </span>
          <span className="cardbox-contact-icon" aria-hidden>
            →
          </span>
        </button>
        <button
          type="button"
          className="cardbox-contact-card"
          onClick={() => void openExternal(SITE_URL)}
        >
          <span className="cardbox-contact-text">
            <span className="cardbox-contact-title">藕記的網站</span>
            <span className="cardbox-contact-sub">下載新版、看介紹，在瀏覽器打開。</span>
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
            <span className="cardbox-contact-sub">藕記免費開發。喜歡的話,請我喝杯咖啡,是我繼續做下去的動力。</span>
          </span>
          <span className="cardbox-contact-icon" aria-hidden>
            ↗
          </span>
        </button>
      </section>
    </div>
  )
}
