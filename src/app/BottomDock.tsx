import { IconQuestion, IconSection } from '../card/icons'
import { IconPlus } from './toolbarIcons'
import { newCardAtCenter, newQuestionSetAtCenter, newSectionAtCenter } from './newCardAtCenter'
import { ZoomControl } from './ZoomControl'

// 下方工具塢(2026-11-15 版面重排,方向 C 浮島)
//
// 「往白板上放東西」和「叫東西出來」的動作集中在下方中央:新卡片、問題集、群組、時光機、問 AI。
// 以前這些在右上角的頂列裡,問題集與群組只在右鍵選單(右鍵選單不准有獨家指令)。
// 兩側面板的下緣停在工具塢上方,所以它不用讓位。
// 2026-12-09 方向 A 第 5 期:工具塢只放「建立與縮放」。時光機、問 AI 是去找東西,搬到頂部右島;
// 縮放從右下角搬進來,接在建立鈕後面(右下角的縮放鈕會被貼右邊的卡片資訊側欄蓋住,以前得跟著讓位)。

export function BottomDock() {
  return (
    <div className="cardbox-dock-row">
      <div className="cardbox-dock cardbox-island" role="toolbar" aria-label="建立與縮放">
        <button
          type="button"
          className="ui-btn cardbox-toolbar-btn is-primary"
          title="在畫面中央新增一張卡片(Ctrl+N)"
          onClick={newCardAtCenter}
        >
          <IconPlus />
          <span>新卡片</span>
        </button>
        <button
          type="button"
          className="ui-btn cardbox-toolbar-btn is-labeled is-dock-extra"
          title="建一張問題集:先列出你對這個領域的疑問,之後把回答它的卡片指進來"
          onClick={newQuestionSetAtCenter}
        >
          <IconQuestion width={16} height={16} />
          <span>問題集</span>
        </button>
        <button
          type="button"
          className="ui-btn cardbox-toolbar-btn is-labeled is-dock-extra"
          title="在畫面中央建一個群組(Ctrl+G)"
          onClick={newSectionAtCenter}
        >
          <IconSection width={16} height={16} />
          <span>群組</span>
        </button>
        <span className="cardbox-toolbar-sep" aria-hidden />
        <ZoomControl />
      </div>
    </div>
  )
}
