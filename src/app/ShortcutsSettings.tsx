// 快捷鍵一覽 — 設定 modal 的一個分頁(2026-07-05:從獨立 ShortcutsPanel 收編進設定)。
//
// 為什麼要有這張表:Ctrl+G / Ctrl+\ / Ctrl+F 這類快捷鍵在畫面上沒有任何入口,
// 不知道的人永遠不會知道。這裡是唯一一份「全部列出來」的地方,新增快捷鍵時記得同步加進 GROUPS。

import { isMac } from './platform'
import { useUiStore, type WheelMode } from '../store/uiStore'

type Row = { keys: string[]; desc: string }
type Group = { title: string; rows: Row[] }

// mac 上 Ctrl 快捷鍵實際吃的是 ⌘(handler 都收 metaKey),表要顯示使用者真正按的鍵
const MOD = isMac ? '⌘' : 'Ctrl'

const GROUPS: Group[] = [
  {
    title: '白板',
    rows: [
      { keys: ['右鍵空白'], desc: '新卡片 / 群組選單' },
      isMac
        ? { keys: ['雙指捲動'], desc: '平移白板(中鍵拖曳也可以)' }
        : { keys: ['中鍵拖曳'], desc: '平移白板' },
      { keys: ['Space', '拖曳'], desc: '平移白板(壓在卡片上也行)' },
      isMac
        ? { keys: ['Pinch'], desc: '縮放(以游標為錨,⌘+捲動也可以)' }
        : { keys: ['滾輪'], desc: '縮放(以游標為錨)' },
      { keys: [MOD, '='], desc: '放大一步(以可見白板中心為錨)' },
      { keys: [MOD, '-'], desc: '縮小一步' },
      { keys: [MOD, '0'], desc: '回到 100%' },
      { keys: ['Shift', '1'], desc: '整板塞進視口' },
      { keys: ['Shift', '2'], desc: '選取範圍塞進視口' },
      { keys: ['左鍵拖空白'], desc: '框選多張卡' },
      { keys: ['拖遠景卡'], desc: '縮小成色塊後仍可拖曳移動卡片' },
      { keys: ['Alt', '拖遠景卡'], desc: '縮小後從卡片拉線(近景用工具列連線鈕)' },
      { keys: ['方向鍵'], desc: '微移選取的卡 1px(Shift 一次 22px,剛好一格點陣);沒選取時平移白板(Shift 一次三分之一視口)' },
      { keys: [MOD, '方向鍵'], desc: '跳到那個方向最近的卡(選取跟過去,卡在畫面外鏡頭會跟過去)' },
      { keys: ['Enter'], desc: '選了一張卡時進入編輯' },
      { keys: [MOD, 'N'], desc: '新卡片(建在畫面中央)' },
      { keys: [MOD, 'D'], desc: '複製選取的卡(往右下錯開)' },
      { keys: [MOD, 'A'], desc: '選取視口內所有卡' },
      { keys: [MOD, 'G'], desc: '建群組(有選取時包住選取的卡)' },
      { keys: [MOD, 'Z'], desc: '復原白板操作' },
      { keys: [MOD, 'Shift', 'Z'], desc: `重做(或 ${MOD}+Y)` },
      { keys: [MOD, 'C'], desc: '複製選取卡片的筆記(標題 + 子彈,不含原文區)' },
      { keys: ['Delete'], desc: '刪除選取的卡片或連線' },
      { keys: ['Esc'], desc: '退出編輯(那張卡留在選取);再按一次清空選取' },
    ],
  },
  {
    title: '卡片',
    rows: [
      { keys: ['點一下'], desc: '進入編輯(游標落在點擊處)' },
      { keys: [MOD, '點卡片'], desc: '加入 / 移出多選' },
      { keys: [MOD, 'Enter'], desc: '全螢幕開卡 / 退出' },
      { keys: [MOD, 'Shift', 'Enter'], desc: '摺疊 / 展開卡片' },
      { keys: ['拖連線鈕'], desc: '拖卡片工具列的連線鈕到另一張卡 = 建連線' },
    ],
  },
  {
    title: '編輯器內',
    rows: [
      { keys: ['/'], desc: '區塊選單(標題 / 清單 / 表格…)' },
      { keys: ['/='], desc: '常用符號(《》〈〉「」→ ⤷ ▌ • …);/=箭 直接篩' },
      { keys: ['「 ( 《 …'], desc: '括號自動成對,游標停中間;選取文字再打括號 = 包起來' },
      { keys: ['[['], desc: '引用其他卡片' },
      { keys: ['#標籤'], desc: '自動變成標籤' },
      { keys: [MOD, 'B'], desc: '粗體' },
      { keys: [MOD, 'I'], desc: '斜體' },
      { keys: ['Tab'], desc: '清單縮排(Shift+Tab 退回)' },
      { keys: [MOD, 'F'], desc: '卡內搜尋' },
      { keys: [MOD, 'S'], desc: '立即儲存' },
    ],
  },
  {
    title: '面板',
    rows: [
      { keys: [MOD, 'K'], desc: '搜尋(全文 / 語意)' },
      { keys: [MOD, '\\'], desc: '右側資訊面板(反向連結 / 連出去 / 標籤)' },
      { keys: [MOD, 'Shift', 'L'], desc: 'AI 助理面板' },
      { keys: [MOD, 'Shift', 'M'], desc: '語音輸入(開始 / 停止)' },
      { keys: ['?'], desc: '這張表' },
    ],
  },
]

// 滾輪動作(2026-11-01 A5):自動判斷滑鼠 / 觸控板;平滑滾輪的滑鼠會被當成觸控板,這裡可以強制
const WHEEL_MODES: { value: WheelMode; label: string }[] = [
  { value: 'auto', label: '自動(滑鼠滾輪縮放、觸控板雙指平移)' },
  { value: 'zoom', label: '一律縮放' },
  { value: 'pan', label: '一律平移' },
]

export function ShortcutsSettings() {
  const wheelMode = useUiStore((s) => s.wheelMode)
  return (
    <div className="cardbox-shortcuts-body">
      {!isMac && (
        <section className="cardbox-shortcuts-group">
          <h3>滾輪動作</h3>
          <div className="cardbox-shortcuts-row">
            <span className="desc">
              <select
                value={wheelMode}
                onChange={(e) => useUiStore.getState().setWheelMode(e.target.value as WheelMode)}
                aria-label="滾輪動作"
              >
                {WHEEL_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </section>
      )}
      {GROUPS.map((g) => (
        <section key={g.title} className="cardbox-shortcuts-group">
          <h3>{g.title}</h3>
          {g.rows.map((r) => (
            <div key={r.desc} className="cardbox-shortcuts-row">
              <span className="keys">
                {r.keys.map((k, i) => (
                  <span key={k}>
                    {i > 0 && <span className="plus">+</span>}
                    <kbd>{k}</kbd>
                  </span>
                ))}
              </span>
              <span className="desc">{r.desc}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
