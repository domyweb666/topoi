import { useEffect } from 'react'
import { useUiStore } from '../store/uiStore'

// 快捷鍵總表(按 ? 或 LeftNav 的 ? 按鈕開啟)。
//
// 為什麼要有這張表:Ctrl+G / Ctrl+\ / Ctrl+F 這類快捷鍵在畫面上沒有
// 任何入口,不知道的人永遠不會知道。這裡是唯一一份「全部列出來」的地方,
// 新增快捷鍵時記得同步加進 GROUPS。

type Row = { keys: string[]; desc: string }
type Group = { title: string; rows: Row[] }

const GROUPS: Group[] = [
  {
    title: '白板',
    rows: [
      { keys: ['右鍵空白'], desc: '新卡片 / Section 選單' },
      { keys: ['中鍵拖曳'], desc: '平移畫布' },
      { keys: ['滾輪'], desc: '縮放(以游標為錨)' },
      { keys: ['左鍵拖空白'], desc: '框選多張卡' },
      { keys: ['Ctrl', 'G'], desc: '建 Section(有選取時包住選取的卡)' },
      { keys: ['Ctrl', 'Z'], desc: '復原白板操作' },
      { keys: ['Ctrl', 'Shift', 'Z'], desc: '重做(或 Ctrl+Y)' },
      { keys: ['Delete'], desc: '刪除選取的卡片或連線' },
      { keys: ['Esc'], desc: '退出編輯 / 清空選取' },
    ],
  },
  {
    title: '卡片',
    rows: [
      { keys: ['點一下'], desc: '進入編輯(游標落在點擊處)' },
      { keys: ['Ctrl', '點卡片'], desc: '加入 / 移出多選' },
      { keys: ['Ctrl', 'Enter'], desc: '全螢幕開卡 / 退出' },
      { keys: ['Ctrl', 'Shift', 'Enter'], desc: '摺疊 / 展開卡片' },
      { keys: ['拖連結鈕'], desc: '拖卡片工具列的連結鈕到另一張卡 = 建連結' },
    ],
  },
  {
    title: '編輯器內',
    rows: [
      { keys: ['/'], desc: '區塊選單(標題 / 清單 / 表格…)' },
      { keys: ['[['], desc: '引用其他卡片' },
      { keys: ['#標籤'], desc: '自動變 tag' },
      { keys: ['Ctrl', 'B'], desc: '粗體' },
      { keys: ['Ctrl', 'I'], desc: '斜體' },
      { keys: ['Tab'], desc: '清單縮排(Shift+Tab 退回)' },
      { keys: ['Ctrl', 'F'], desc: '卡內搜尋' },
      { keys: ['Ctrl', 'S'], desc: '立即儲存' },
    ],
  },
  {
    title: '面板',
    rows: [
      { keys: ['Ctrl', 'K'], desc: '搜尋(全文 / 語意)' },
      { keys: ['Ctrl', '\\'], desc: '右側資訊面板(Backlinks / Tags)' },
      { keys: ['Ctrl', 'Shift', 'L'], desc: 'AI 助理面板' },
      { keys: ['?'], desc: '這張表' },
    ],
  },
]

export function ShortcutsPanel() {
  const open = useUiStore((s) => s.shortcutsOpen)
  const close = () => useUiStore.getState().setShortcutsOpen(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    // capture:搶在 useCanvasKeyboard 的 Esc(清空選取)之前
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!open) return null

  return (
    <div className="cardbox-shortcuts-overlay" onClick={close}>
      <div
        className="cardbox-shortcuts-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="快捷鍵一覽"
      >
        <div className="cardbox-shortcuts-header">
          <span>快捷鍵一覽</span>
          <button type="button" onClick={close} aria-label="關閉">
            ✕
          </button>
        </div>
        <div className="cardbox-shortcuts-body">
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
      </div>
    </div>
  )
}
