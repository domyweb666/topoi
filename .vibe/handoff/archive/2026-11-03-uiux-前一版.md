# Handoff(UIUX 這條線):縮放分層大改完並 push;等多米實機看縮放手感、新圖示與上次留下的三件

> 產出時間:2026-11-02 10:52
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫。
> 上一版在 `.vibe/handoff/archive/2026-11-02-1730-uiux.md`(檔名的時間寫錯,實際是 05:03 那次 commit)。
> 兩條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔。

## ✅ 這次完成了什麼(11-02 05:00–10:50,commit `2b46706` 到 `62e3df8`,全部已 push)

- 拆檔(純搬家):找路層標題搬到 `canvas/cardCanvasTitle.ts`、CanvasLayer 每幀繪製搬到 `canvas/canvasLayerDraw.ts`(`2b46706`)
- 換 app 圖示的藕片:多米用 ChatGPT 生圖(`.uiux-win/05-設計代號/圖示參考/ouji-mark-new.png`),描成向量換掉三個 SVG,16px 逐像素重畫(`9ba3801`)
- 拿掉結構層(地標泡泡、群組內連線過濾、鄰居強調,刪 `landmarks.ts`、`cardGroupCache.ts`),拉多遠都照找路卡片畫(`c07204b`)
- 完整卡片門檻改成設定值(設定 → 外觀 → 完整卡片,20%–100%,預設 50%,遲滯上下 7%);卡片螢幕寬 < 36px 只畫白卡片(`5a5cf22`、`bd3c7b4`)
- 兩個交界加過渡:完整 ↔ 找路 0.2 秒淡入淡出(畫布同時畫兩種樣子、標題只畫一份並漸變字級、DOM 卡與 SVG 連線等淡完才掛、箭頭跟著淡);找路 ↔ 白卡片在卡片寬 48 → 36px 跟著縮放淡(`5129a94`)
- 找路卡片的標題:最小字級 12 → 10px(`b4b3c3b`);拉遠時放大,多米比過兩版選的(33 × 門檻 × √(門檻 ÷ zoom),最大 28px、一行至少 4 字、最多三行)(`32b5e22`)
- 縮放中標題不重排:照排版倍率排好、整塊等比縮放,停手 200ms 或倍率差 1.6 倍才重排,150ms 淡入淡出(新檔 `canvas/cardCanvasTitleBlock.ts`)(`62e3df8`)
- 新探針 `dom-density.mjs`(畫面上幾張完整卡片開始 lag;`FADE` / `WHEEL` / `WARM` / `SHOTS` 量換層)、`title-zoom.mjs`(滾輪縮放時標題逐幀);`lod-seam.mjs`、`lod-real-shots.mjs` 會把門檻寫進 localStorage
- 寫總表 `docs/縮放層級總表.md`:四種樣子、所有門檻與程式位置、效能數字

驗證基準:tsc、eslint、vitest 259、e2e 58 全過;`lod-seam.mjs` 50% 量 14 張卡,13 張 1px 內。

## 🚧 還沒做完 / 待決定

1. **多米實機看**(桌面版開著):
   - 縮放手感:11-02 中午多米看過「拉遠時放大」不要;又說 50% → 7% 標題一直變。改成縮放中完全不重排:30% 以上照門檻處的斷行等比縮放,以下 10px 一行、右緣淡出(DECISIONS 11-02 最後一條)。待多米實機看。要調就改 `cardCanvasTitleBlock.ts` 的 `TAIL_BAND` 1.25(第二行淡掉那段)、`FADE_W` 10(右緣淡出寬)
   - ~~縮放手感、兩個交界的淡入淡出~~:11-03 多米實機看過都 ok,`TAIL_BAND` / `FADE_W` 不用調
   - 11-03 版本號懸在半空(對著已拿掉的小地圖擺的),改貼在縮放鈕正上方(`VersionBadge.tsx` bottom 56)
   - ~~新圖示在工作列~~:11-03 發現工作列是 16 逐像素版放大(tauri-codegen 2.6 拿 ico 第一張),改成 32 排第一(`204da51`),多米看過說對了。深色工作列、150% 縮放還沒特別看
   - ~~上次留下的三件~~:11-03 多米說都 ok
2. ~~app 內 logo~~:11-02 中午換成新藕片(`a66e879`),Mac icns、開始功能表磚等也重產。重產方法寫在 `.uiux-win/05-設計代號/app圖示規格.md`。待多米看 Mac 版與開始功能表磚
3. ~~深色版插畫~~:11-03 接上。`sin-*-dark.webp` 三張(640px),`GettingStartedSettings` 依 `themeStore.resolved` 選圖,CSS 的壓暗拿掉。待多米在深色模式的新手上路看一眼
4. **拆檔**:`cardCanvasRenderer.ts` 已拆成 266 + `cardCanvasLinePaint.ts` 134(`7895e78`);11-03 `useGestures.ts` 343 → 245,滾輪該交給誰搬到 `wheelRouting.ts`、平移縮放的 rAF 合併搬到 `cameraFrameBatch.ts`(純搬家)。剩 `cardCanvasWayfinding.ts` 300 接近上限
5. **已知小問題**:第一次在某一區拉遠跨過完整卡片門檻有 2 幀約 35ms(完整卡片畫法第一次畫那些卡要量字);縮到 10px 以下時標題縮放中先跟著卡片變小、停手才回到 10px(刻意的,跟地圖一樣)
6. **不用再提**:Store 版圖示 targetsize(多米說暫時不碰)、鍵盤 B 方案(先不做)
7. **另一條線回來時轉告**:DOM 門檻改讀 `uiStore.fullCardZoom`(預設 0.5,`foveaIds.highTierAt` 遲滯上下 7%、`tierFadeProgress` 換層淡入淡出);`computeFoveaIds` 多回傳 `domTier`,淡入期間不掛 DOM;結構層與地標刪了;`drawCanvasLayer` 回傳 true = 換層淡入淡出中要再排一幀(11-02 中午拿掉 setTimeout 那套);找路卡片的標題由 `cardCanvasTitleBlock` 決定(30% 以上照門檻處斷行等比縮放、以下一行右緣淡出,沒有模組狀態)

## 📌 關鍵決策(定下來了,下次別再爭論)

這次定的:
- 拉多遠都照找路卡片畫(標題在卡片裡、灰線、全部連線);沒有結構層、沒有地標泡泡
- 完整卡片門檻是設定值,預設 50%;不加畫面上 DOM 卡張數上限(看自然排法,不看擠滿)
- 卡片螢幕寬 < 36px 只畫白卡片,48px 起開始淡
- 找路卡片的標題跟著縮小(33 × 倍率)、最小 10px、最多兩行;縮放中不重排,停手後才重排。拉遠時放大試過,多米不要
- 交界淡入淡出 0.2 秒、標題只畫一份;Windows 關掉動畫效果時直接切換
- 新藕片:蛋形孔,上二中三下二;16px 版中孔 4×4 去角

延續之前的:
- 強調色預設藕荷;`--ap-accent*` 是互動用、`--cb-accent*` 是品牌與卡片裡的東西
- 卡片整張白;白板卡字級 = 文章頁手機那組,放大編輯 = 電腦那組;標題維持微軟正黑體
- 第一行 H1 是固定標題:沒有拖曳把手,別的塊也不能放到它上面
- 預覽一律照三格貼合卡高;子問題只留細左線;右下角小地圖拿掉;小尺寸 app 圖示(32 以下)沒有底的方塊

## 📂 下個會話最重要的檔案

- `docs/縮放層級總表.md`:四種樣子與所有門檻,改縮放相關的東西先看這份
- `DECISIONS.md` 11-02 最後七條(拿掉結構層 → 縮放中標題不重排),每條有量測數字
- `src/canvas/foveaIds.ts`(門檻、換層計時)、`canvasLayerDraw.ts`(兩種樣子怎麼疊)、`cardCanvasWayfinding.ts`、`cardCanvasTitle.ts`(斷行、量字)、`cardCanvasTitleBlock.ts`(標題怎麼跟著縮放)
- `src/store/uiStore.ts`(`fullCardZoom`)、`src/app/AppearanceSettings.tsx`
- `.uiux-win/05-設計代號/app圖示規格.md`、`scripts/build-icons.mjs`
- 探針:`scripts/feel-probes/title-zoom.mjs`、`dom-density.mjs`、`lod-seam.mjs`、`lod-real-shots.mjs`

## ⏭️ 下一步從哪繼續

1. 讀這份
2. 問多米 🚧 第 1 點實機看的結果,縮放手感先問。要調就改 `cardCanvasTitleBlock.ts` 的兩個常數,改完跑 `title-zoom.mjs` 逐幀確認(先 preview_start 開一個新的 vite,`TOPOI_PORT` 給它的 port)
3. 問 🚧 第 2 點 Mac 版與開始功能表磚、第 3 點深色插畫看起來如何
4. 都沒回報的話,提議拆 `cardCanvasWayfinding.ts`(300 行)

## 🗑️ 這次會話的雜訊(下次別重新討論)

- 改 store 之後 tauri dev 的熱更新會留下舊模組(設定頁寫新的 store、畫布還讀舊的),看起來像設定沒作用:改 store 後整個重開。停背景工作只關掉 npm 外殼,`topoi.exe` 和佔 5173 的 vite 要另外 taskkill
- 探針要用剛開的 vite(preview_start 會開在 5174);熱更新過的 5173 拿不到 app 那份模組
- 改前改後量效能別用 worktree 加 node_modules junction:`git worktree remove --force` 會順著刪掉專案本體的 node_modules(已記進記憶)
- Bash heredoc 會吃反斜線(`/\\/g` 變 `/\/g`),含反斜線的腳本用 Write 工具寫;git 操作過的檔案在工作區是 CRLF,用字串比對改檔要先把 CRLF 轉 LF
- Playwright `page.emulateMedia({ reducedMotion: 'reduce' })` 可以當「關掉動畫」的對照組
- 內建瀏覽器面板隱藏時 rAF 不跑,量 DOM 用 Playwright 腳本;Playwright 的 webServer 會沿用已經開著的 4180
