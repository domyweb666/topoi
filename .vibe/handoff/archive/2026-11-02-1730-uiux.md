# Handoff(UIUX 這條線):交接清單 1–7 全做完,多米實機看過兩輪,配色字級定案;剩桌面版驗收與幾件小事

> 產出時間:2026-11-02 01:13
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫。
> 上一版在 `.vibe/handoff/archive/2026-11-02-0113-uiux.md`。
> 兩條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔。

## ✅ 這次完成了什麼

全部在本機 master,沒 push(master 領先 origin 50 個 commit,含另一條線的)。commit 從 `bb6f621` 到 `0ac8fa3`。

- 紀錄補齊:深色、對比主題、三格高度、抖動寫進 DECISIONS 與審查紀錄(`bb6f621`)
- 版本紀錄:改之前的樣子存進 `cardbox/.versions/<id>/<毫秒>.md`,md 真的變了且隔 10 分鐘才存,還原前、刪卡前一定存,每張 20 版,刪掉的卡留 30 天;卡片資訊 →「⟲ 版本紀錄」對話框看舊版、還原(Ctrl+Z 可退)(`6581396`)
- 第三區塊拉不下去 / 拉不上去 / 拉下緣反而是區塊二在長:預覽第二格改 `flex: 1 1 0`、拉下緣時卡高照格子實際變的量走、拿掉 1200 / 900 上限(`75fbb73`)
- 強調色機制:Rust `system_accent`(windows crate 的 UISettings)、`--ap-accent*` 七個互動色代號、對比不過關退回藕荷(`cbedb0f`);11-02 多米看完預設改回藕荷,「跟隨 Windows」留在設定 → 外觀(`4aab23a`)
- 第三次審查小項:視窗 minWidth 500 / minHeight 400、錯誤訊息三段式(`failMessage.ts`)(`00d2b8a`);時光機「回到原位」做了又拿掉(多米說不需要)
- Ctrl + 方向鍵跳到那個方向最近的卡(`canvas/spatialNav.ts`、`jumpToNeighbor.ts`)(`78ec1a5`)
- 設計代號文件:快捷鍵表、詞彙表、app 圖示規格,主題檢查表補深色與對比主題(`9126a52`);照詞彙表把畫面上的英文和不一致用字改掉(`a4fdd1d`)
- `lint:tokens` 掛進 commit 前檢查:`.githooks/pre-commit` 只查暫存的檔,`npm install` 時 `scripts/install-hooks.mjs` 自動設 `core.hooksPath`;規則補抓色碼不在字串開頭的寫法(`1544bb1`、`a4e1698`)
- 窄視窗頂列不重疊:560 以下搜尋只剩放大鏡、聚焦才展開;360 以下收進「⋯ 更多」;200 以下新卡片也收進去(`f76c6da`)
- 多米實機回饋第二輪:卡片整張白(`--cb-note-band` 透明)、陰影加深;卡片字級照網站文章頁規格,白板用手機那組(H1 33 / 內文 17 / 行高 1.8)、放大編輯用電腦那組(H1 44 / 內文 18 / 行高 1.9),字型維持微軟正黑體;canvas 字級段距同步,找路層標題改成 `max(12, 33 × zoom)`(`c39ceb6`)
- 多米實機回饋第三輪:選單刪除項目滑過改淡紅、右下角小地圖拿掉、預覽與編輯中的間距一致(預覽筆記區 `box-sizing: border-box`)、原文內文上內距 4 → 10(`0ac8fa3`)

## 🚧 還沒做完 / 待決定

1. ~~**多米桌面版驗收**~~:11-02 多米回報 `.vibe/操作清單-UIUX待驗.md` 全部 OK
2. **另一條線要知道的事**(它回來時轉告,或寫進它的交接):
   - `canvas/cardCanvasStyles.ts` 的字級、行高、段距、縮排、清單下距、圓點位置全換了(對應 DOM 的新字級)
   - `canvas/cardCanvasWayfinding.ts` 的卡片標題改成跟著 zoom 縮放(`titleMetricsAt`),字寬 / 斷行 / 基線快取按整數字級分開存;地標標籤仍是固定 12px
   - `canvas/cardCanvasNote.ts` 的 `SRC_BODY_PAD_TOP` 4 → 10
   - `canvasPalette.ts` 的 `noteBand` 改透明、小地圖色票改灰
   - `lod-seam.mjs` 上內距改 10 之後重量過(0.73 / 0.75 / 0.77),跟改之前 c39ceb6 的數字一模一樣;兩邊都有幾張卡差 2px,不是這次改出來的
   - 11-02 下午又動了 canvas:問題集卡的問題模組遠景畫法(新檔 `cardCanvasQa.ts`,解析多一種 `question` 行)、結構層鄰居地標(`landmarks.ts` 的 `focusNeighbors`)、對比主題色票快取改用指紋(`canvasPalette.ts`)。`cardCanvasWayfinding.ts` 390 行、`CanvasLayer.tsx` 350 行,下次動先拆
3. **鍵盤 B 方案**:11-02 跟多米用白話解釋過,建議先不做(他主要用滑鼠),等有人要純鍵盤操作再說
4. ~~app 圖示~~:11-02 Claude 代畫(`scripts/build-icons.mjs`)。待多米在淺 / 深色工作列、150% 縮放看;Store 版 targetsize 要加 `makepri` 一步,沒做
5. ~~block-dnd 兩條~~:11-02 修好。原因是 11-01 起第一行 H1 固定、沒有把手,測試還在拖它;`block-dnd` 與 `batch-a-dnd` 共四條改成先打一行標題、拖後面的塊,另加一條「標題沒有把手」。全部 e2e 過。多米說要擋「拖到固定標題上面」,也做了(落點從第二塊算起,見 DECISIONS.md 同日條目)
6. ~~fsAdapter.ts 拆檔~~:11-02 拆出 `indexFile.ts`,392 → 241 行
7. ~~第三次審查第 6 條~~:審查紀錄已補結案
8. ~~verify-batch4 量小地圖~~:F4 那段已拿掉

11-02 下午修掉的小毛病:預覽也照三格貼合卡高(多米白板 6 組卡會疊在一起,他說自己挪:34cffb×9f1494、108fb5×7a85df、1594fc×dc9d3e、38e68c×420de2、6ec6cf×a0d535、89aee8×e88bf5)、歡迎卡標題後的空行、深色下新手上路三張照片壓暗(深色版生圖提示詞在 `.uiux-win/05-設計代號/深色插畫提示詞.md`,等多米生)、對比主題之間切換不用重開視窗。

已知限制(做了但不完美):
- 問題集卡遠景:子問題照頂層字級算,後面的列往下偏約 15px;答過的列的淡底與卡片小標籤不畫。多米白板目前沒有問題集卡
- 對比主題換色靠「視窗拿回焦點」重比系統色,Windows 實機沒試過(無頭只能模擬)
- CI 沒掛 lint:tokens,本機 hook 被 `--no-verify` 繞過就沒人攔

## 📌 關鍵決策(這次定下來的,下次別再爭論)

- 強調色預設藕荷;`--ap-accent*` 是互動用、`--cb-accent*` 是品牌與卡片裡的東西,兩組都留著
- 卡片整張白,標題靠底下那條線分開;群組底色不動
- 白板卡字級 = 文章頁規格的手機那組,放大編輯 = 電腦那組;標題字型維持微軟正黑體,不包 Noto Serif TC
- 白板卡不加字距、H4 以下跟內文同大(canvas 量字不吃 CSS 字距、把 #### 當段落畫)
- 選單刪除項目滑過用淡紅底紅字;實心紅只給確認框
- 右下角小地圖拿掉(元件檔留著)
- 時光機不做「回到原位」
- 版本紀錄只存 md(顏色、標籤、位置不存),10 分鐘一版、每張 20 版、備份 zip 不帶
- 窄頂列靠 CSS 容器查詢收,跟頂列寬度走、不量視窗
- 卡片之間移動用 Ctrl + 方向鍵;純方向鍵的三種用途(平移 / 微移 / 進工具列)不動
- commit 前檢查只查暫存的檔,不裝 husky

## 📂 下個會話最重要的檔案

- `.vibe/操作清單-UIUX待驗.md`:桌面版驗收清單
- `.uiux-win/審查紀錄.md`:最後幾段是 11-02 三輪實機回饋
- `DECISIONS.md`:11-01、11-02 的 UIUX 條目在檔案最後
- `.uiux-win/05-設計代號/`:代號表、使用規則、主題檢查表、快捷鍵表、詞彙表、app 圖示規格
- `src/app/theme-apple.css`:白板卡字級那段(搜「2026-11-02 多米給了網站文章頁的字體規格」)
- `src/app/App.css`:放大編輯字級(搜「放大編輯的字級照網站文章頁規格」)
- `src/canvas/cardCanvasStyles.ts`、`cardCanvasWayfinding.ts`:改 DOM 字級一定要同步這兩支
- `src/persistence/cardVersions.ts`、`src/card/CardVersionsModal.tsx`:版本紀錄
- `src/app/accentStore.ts`、`accentColor.ts`、`src-tauri/src/accent.rs`:強調色
- `src/app/ToolbarMore.tsx`、`theme-apple-chrome.css` 的容器查詢:窄頂列

## ⏭️ 下一步從哪繼續

1. 讀這份,再讀 `.uiux-win/審查紀錄.md` 最後三段
2. 11-02 的清單全做完。先問多米三件實機要看的:新圖示在工作列上、預覽卡高貼合後疊在一起的 6 組有沒有挪好、對比主題之間切換拉遠畫面有沒有跟著換色
3. 等多米的:深色版插畫(他用 ChatGPT 生)。可提議的:Store 版圖示加 makepri、`cardCanvasWayfinding.ts` / `CanvasLayer.tsx` 拆檔

## 🗑️ 這次會話的雜訊(下次別重新討論)

- Bash 的 heredoc 裡寫 Python 處理反斜線常出錯(`\b`、`\\` 被吃掉);要改含反斜線的檔,先用 Write 寫成 .py 再跑,或直接用 Edit
- dev 伺服器一律用 preview_start 開,不要用 Bash 跑 vite(這次犯過一次,馬上關了)
- 內建瀏覽器面板是隱藏的:CSS 動畫與 rAF 不跑,截圖會停在動畫第一幀(按鈕字色、對話框半透明都是這樣);截圖改用 Playwright,或先 `document.getAnimations().forEach(a => a.finish())`
- Playwright 測試的視窗是 1280×720,卡片字級變大後很容易長出視窗外,把手拖不到;寫拖曳測試時建卡位置放上面
- `src-tauri/Cargo.lock` 被 gitignore,加 crate 不會出現在 diff 裡
