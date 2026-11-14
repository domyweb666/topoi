# Handoff(UIUX 這條線):版面重排成「浮島」做完七片加連線群組入口;桌面版沒實機看;沒 push

> 產出時間:2026-11-15 02:00
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫。
> 上一版(11-14 21:24,設計系統前三步)存在 `.vibe/handoff/archive/2026-11-15-前一版-uiux.md`。
> 多條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔,commit 當下才 add。`LibraryTile.tsx`、`SearchBar.tsx`、`src/card/markdown/readable*`、`scripts/demo-video/` 是別的會話的,不要碰。`git stash` 一定要帶路徑。

## ✅ 這次完成了什麼(11-14 深夜到 11-15)

多米說「參考 E:\domy-design 重新設計全部 UI」,選「連版面一起重排」。藕記 master 領先 origin 13 個 commit,這輪是後面八個:

| commit | 內容 |
|---|---|
| `eb8478d` | 核心動作卡與流程的暫定版、三個方向的線框(A 頂列、B 導覽軌、C 浮島),多米選 C |
| `5444f2b` | 頂列拆成三塊島(卡片庫與 Logo、搜尋、資訊與更多);下方中央新增工具塢 `BottomDock.tsx` |
| `c2aad5e` | 卡片庫、AI 助理、卡片資訊改成浮在白板上的卡;右邊兩塊一次開一個;`InfiniteCanvas` 可見寬度不再扣面板 |
| `e3cb64f` | 1007 以下一次開一邊面板、640 以下面板鋪滿;右上「更多」選單常駐;Ctrl+N 新卡片 |
| `2b6b472` | 按鈕 13 種 class 收成 `src/ui/button.css` 的 `.ui-btn` / `.ui-action`,高度只剩 32 與 28;App.css 4986 → 4772 行 |
| `02add7a` | 設定對話框窄版:分類不折行、選項卡直排 |
| `d485958` | 點連線浮出小工具列(`LinkSelectionBar.tsx`);群組標題旁加「更多」鈕 |

驗證基準:tsc(`-p tsconfig.app.json`)、eslint、check-tokens、vitest 263、playwright 58 過 1 略過。全部在瀏覽器 dev 版與無頭 Playwright 驗的。

## 🚧 還沒做完 / 待決定

1. **Tauri 桌面版完全沒實機看過。** `.uiux-win/03-線框/視窗與輸入檢查表.md` 的「待實機」一格都沒跑:貼齊、顯示縮放 150%、文字放大、純鍵盤、觸控。Ctrl+N 只有桌面版收得到(瀏覽器拿去開新視窗),沒驗過。下次先請多米 `npm run tauri:dev` 看一輪
2. **push**:藕記沒推,等多米說推
3. **閘門都沒過**(`.uiux-win/閘門紀錄.md`):核心動作卡多米跳過沒填,成功的感覺、不做清單、存在感上限三欄空著;方向是多米自選,沒給沒看過的人測。線框照「白板是主角」畫,那是 Agent 訂的工作假設
4. **右鍵還有獨家的**:摺疊卡片、複製卡片只有快捷鍵;卡片右鍵的「分析連結」有沒有在「更多動作」裡沒查
5. **純鍵盤選不到連線**(Tab 走不到線),鍵盤拉線也沒有
6. **卡片標題列按鈕維持 26**:綁卡片版位與 canvas 遠景,收到 28 要動 `CARD_STYLE_VERSION`、跑 `lod-seam.mjs`,要先問
7. **domy-design 沒回寫**:28 這一階(`.is-sm`)是藕記先加的;設計系統 Artifact 的 `dd-action` 寫「白底加細框」,藕記實際是灰填色,兩邊不一致,待多米決定改哪邊
8. **卡片庫開著時畫面上兩顆藕荷實心按鈕**(卡片庫的「+ 卡片」與工具塢的「新卡片」)
9. **第四步其餘元件沒收**:選單 / 對話框 10 幾種 class、輸入框、開關、分段切換還是各寫各的。App.css 還有 4772 行
10. **沒逐一看過的畫面**:確認框、匯入對話框、選字列、卡內尋找、語音提示、AI 訊息下方的按鈕(換了 class,只跑了測試);設定的窄版只看了「AI 供應商」一頁
11. `SectionFrame.tsx` 386 行、`AiAssistantPanel.tsx` 約 398 行,下次動要先拆
12. 上一版交接的待決定事項照舊:app 圖示底色與介面藕荷要不要統一、Mac 版圖示、`/design` 規格頁、TSX inline style 寫死的間距圓角

## 📌 關鍵決策(這次定下來的)

- 版面方向 C 浮島:白板鋪滿視窗,介面是浮在上面的幾塊;主要動作「新卡片」在下方中央
- 面板浮著不推開白板。`InfiniteCanvas` 的 `effectiveW = size.w`;`Minimap.tsx`、`canvasNav.ts` 照舊扣面板(它們算的是沒被擋住的區域)。5000 張兩側面板都開,平移 p90 5.3 → 8.3ms,沒再優化
- 卡片資訊與 AI 助理佔右邊同一塊、互斥(`uiStore` 的 setter),兩個元件沒併,標題列共用 `RightPanelSwitch.tsx`
- 寬度分界:大 1008 以上、中 641–1007、小 640 以下(`uiStore` 的 `NARROW_MAX`)。出自書,沒重新查證
- 按鈕只有 CSS 與 class 名,沒包 React 元件;對話框按鈕照實際生效的灰填色
- 設定維持對話框,沒做線框畫的整頁版
- 群組沒有選取狀態,所以用「更多」鈕開現成選單,沒做浮動工具列
- 細節在 `DECISIONS.md` 11-15 的四條

## 📂 下個會話最重要的檔案

- `DECISIONS.md` 最後四條(11-15)
- `.uiux-win/閘門紀錄.md`、`01-核心動作卡-暫定.md`、`02-流程-暫定.md`(介面清單、指令清單)
- `.uiux-win/03-線框/`:`方向說明.md`、`視窗與輸入檢查表.md`、`右鍵選單表.md`、`線框/index.html`
- `.uiux-win/05-設計代號/按鈕對照表.md`(最後一節是收完的結果)
- `.uiux-win/06-版面重排/截圖/`:每一片的改前改後
- `src/app/TopToolbar.tsx`、`BottomDock.tsx`、`ToolbarMore.tsx`、`RightPanelSwitch.tsx`
- `src/app/theme-apple-toolbar.css`(島、工具塢、連線工具列)、`theme-apple-panels.css`(浮動面板、窄版)、`src/ui/button.css`
- `src/link/LinkSelectionBar.tsx`、`linkActions.ts`
- `scripts/layout-shots.mjs`(1280 與 500 兩種寬度截圖,第三參數 `panels` 先開面板)、`scripts/feel-probes/panel-cost.mjs`(面板開著的幀時間)

## ⏭️ 下一步從哪繼續

1. 讀這份與 `DECISIONS.md` 最後四條
2. 問多米桌面版實機看了沒。看到的問題先修,再做別的
3. 之後的候選(問多米先做哪個):補摺疊與複製卡片的入口;收選單與對話框(第四步的下一種元件,先盤點、列對照表給多米選);回寫 domy-design 的 28 階並對齊 Artifact
4. 動 `src/canvas/`、`cardStore.ts`、`ime.ts`、`src/card/markdown/` 照 CLAUDE.md 5.2 先問

## 🗑️ 這次會話的雜訊(下次別重新討論)

- 內建瀏覽器分頁只有約 800 寬,設 1280 會被裁掉;版面截圖一律用 `layout-shots.mjs`。分頁在背景時動畫停在第一格(浮層看起來半透明),不是 bug
- 線框總覽頁第一版把最窄的排最前面,A 和 B 窄的時候長得一樣,多米看不出差別;改成三個方向寬版直排才看懂
- 用正規表示式刪 CSS 規則會把多行選擇器刪壞;要刪就逐字掃大括號深度
- Bash heredoc 裡的 Python 字串含反斜線時 `str.replace` 會對不上,改用 Edit 工具
- 多米的節奏:每片做完給改前改後截圖,他回「可以,繼續」才 commit
