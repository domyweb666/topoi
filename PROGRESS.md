# PROGRESS.md — Topoi 開發進度

> 這個檔案記錄專案目前進度。Claude Code 在開始任務前應該讀這個檔案了解狀態。

## 目前階段

**階段 5 完成,Topoi 已對齊 Heptabase 核心使用體驗**

### 2026-11-15 吉祥物(蓮蓬頭套的火柴人)

多米選了蓮蓬造型、藕片配色(三個候選在 `docs/brand/mascot-candidates.html`,會動,直接用瀏覽器開)。身體沿用多米的火柴人動作庫,
搬了五個動作(待機、揮手、指向、思考、聳肩)進 `src/mascot/`(多米同意新增資料夾)。放在四個地方:操作提示的頭像、
三個空狀態(空白板、沒有標籤、沒有連結)、AI 回覆中、時光機提示卡。四張靜態插圖不再 import,webp 檔還留著。取捨見 DECISIONS.md 同日條目。

驗證:tsc / eslint / check-tokens 全過,vitest 285(新增 5),e2e 與 `verify-coach.mjs` 重跑;`scripts/feel-probes/shots-mascot.mjs` 截四個位置的
淺色、深色畫面(只截圖,好不好看要人看)。還沒驗的:Tauri 桌面版、對比主題下的吉祥物、「沒有連結」那個空狀態沒截到圖。

### 2026-11-15 聚光燈提示(第一版四個)

多米看了另一個 app 的新手引導,要藕記也有。做成「用到才出現」的提示,沒有開場導覽:拉連線、語意搜尋、時光機、問 AI 各一個,
一次啟動最多出現一個,不攔任何輸入。新資料夾 `src/coach/`(多米同意),規格在 `.uiux-win/07-首次體驗/聚光燈提示規格.md`,
取捨見 DECISIONS.md 同日條目。設定 → 新手上路多一顆「重新顯示操作提示」。

驗證:tsc / eslint / check-tokens 全過,vitest 280(新增 17),e2e 58 過;`scripts/feel-probes/verify-coach.mjs` 無頭實測四個提示、深色、對比主題、
500 px 寬、減少動態共 25 項(先 `npm run dev`)。還沒驗的:Tauri 桌面版、150% 顯示比例、找沒用過的人測。

### 2026-11-01 手感第一批

多米要把使用手感修到極致。先做一輪手感審查寫成 [docs/feel-audit-2026-10-31.md](./docs/feel-audit-2026-10-31.md)
(三十多條、分三批,四件事在 `?seed=40` 實測確認),第一批做完:zoom 的 0.01 量化拿掉(縮到 30% 以下觸控板 pinch 整個被吞)、
編輯中的卡上轉滾輪捲不動就放給白板、中景 canvas 字級對齊白板卡(跨 0.4 不再換一種長相)、Ctrl+Enter 只留 appHotkeys 一處、
放手座標取整、浮動格式列中文、右鍵選單從游標角長出、工具列鈕按下回饋。細節與數字見 DECISIONS.md 同日條目。

驗證:tsc / eslint / vitest 191 / smoke e2e 全過;Playwright 無頭實測每一條。

### 2026-11-01 手感第二批

同日接著做第二批(多米說「做第二批」):鏡頭飛行(新檔 `canvas/cameraAnimation.ts`,九個跳卡入口統一走 `canvasNav.jumpToCard`,置中到可見白板區)、
一格滾輪平滑逼近(時間常數 50ms,觸控板不動)、鍵盤縮放(Ctrl+= / Ctrl+- / Ctrl+0 / Shift+1 / Shift+2)、空白鍵 + 左鍵拖曳平移、
Esc 分兩層、Enter 進編輯、方向鍵微移(1px / Shift 22px,合併成一筆 history)、Ctrl+D 複製、Ctrl+A 選視口內、拖曳陰影、新卡入場動畫
(六個建卡入口都接了)、聚焦模式調淡延遲(0.55 / 350ms,多米沒拍板過這三個數字,先照清單建議值)。細節與選項見 DECISIONS.md 同日第二條。

驗證:tsc / eslint / vitest 191 / smoke e2e 15 全過;`scripts/feel-probes/verify-batch2.mjs` 無頭實測每一條(先 `npm run dev`,
port 不是 5173 就 `TOPOI_PORT=xxxx`)。

### 2026-11-01 手感第三批

多米說「開第三批」,十二條全做:Windows 觸控板雙指捲動改成平移(從事件判斷來源,設定頁可強制縮放 / 平移)、拖卡 / 框選到視口邊緣自動平移
(新檔 `canvas/edgeAutoPan.ts`)、框選邊拖邊亮 + Shift 加選、拖進群組時框框亮(新檔 `section/dropTargetStore.ts`)、多選拖曳整組吸附、
群組拖曳 rAF 合併、選中的卡露出四個角把手、連線 hover 加粗 + 右鍵選單(刪除 / 反轉 / 選兩端,新檔 `link/LinkContextMenu.tsx`,history 新 kind `reverseLink`)、
摺疊 / 展開高度動畫(新檔 `card/useCollapseAnimation.ts`)、遠景三條(G1 zoom ≥ 0.5 排隊中的卡也畫字、G2 0.4 門檻加遲滯 0.38 / 0.42、
G3 每幀 mount 數改成照上一幀耗時自動調 1–6)、筆記卡在遠景畫出三格(新檔 `canvas/cardCanvasNote.ts`,`cardCanvasRenderer.ts` 的常數拆到
`cardCanvasStyles.ts`)、A6 閒置時間用探針量過再定(`scripts/feel-probes/perf-probe.mjs`,關 vsync 量每幀工作量)。細節與數字見 DECISIONS.md 同日第三條。

驗證:tsc / eslint / vitest 191 全過;`scripts/feel-probes/verify-batch3.mjs` 無頭實測每一條、`verify-note-tier.mjs` 截圖對照三格,第一、二批探針重跑也過
(第一批「連送 20 個 3% 縮放」改用 pinch 送:A5 之後小 delta 的無修飾鍵 wheel 是觸控板平移)。

同日補:note-template 兩條 e2e 從 10-31 筆記格也標成捲動區之後就紅,修測試時發現預覽狀態的原文格根本捲不動 ——
原生 `<details>` 的內容包在 `::details-content` 裡,`.cardbox-source` 的 flex 排不到 `.cardbox-source-body`,整格被撐到內容高再被卡片裁掉。
App.css 讓 `::details-content` 也當 flex 容器,原文格回到 126px 可捲(`scripts/feel-probes/measure-source-scroll.mjs`);兩條測試改成「兩個捲動區、看原文那格」。

### 2026-11-01 手感零星四條

多米親手驗完第二、三批說「全部 OK,做零星四條」:拖曳中鎖住滾輪縮放(C6,`body.cardbox-dragging` 時 onWheel 整個不理)、
吸附線換藕荷實線(C7,全 app 唯一一處紅色拿掉)、小地圖視框扣側欄與工具列(F4,改用 `canvasNav.visibleRect()`,點與拖也改以可見白板中心算)、
沒選取時方向鍵平移白板(B3,40px / Shift 三分之一視口,有選取照舊微移)。docs/feel-audit 清單上的條目到此全部做完。細節見 DECISIONS.md 同日第四條。

驗證:tsc / eslint / vitest 191 / smoke e2e 15 全過;`scripts/feel-probes/verify-batch4.mjs` 無頭實測四條(小地圖的框是攔 strokeRect 拿的),verify-batch3 重跑也過。

### 2026-11-01 多米六項回饋

多米親手用了手感三批後截六張圖回饋,六項一起做:空白卡片套標題帶兩格版位(新檔 `card/cardLayout.ts`,白板卡分 note / qa / titled / flat 四種版位)、
選取框往內貼 1px 蓋住邊框、遠景 canvas 螢光查同一張色表(以前寫死黃)、編輯中的卡上滾輪只捲不縮放(推翻同日第一批)、
問題集改三格(Slate 加 `question-set` 容器節點,markdown 落地不變;模組標頭是拖桿,拖桿邏輯抽成 `usePaneDrag`)、
白板卡行高 1.7 / 段距 0.6em / 字距 0(遠景 canvas 用 `blockMargins` + `collapseMargins` 跟著模擬 margin 合併)。細節與數字見 DECISIONS.md 同日第五條。

驗證:tsc / eslint / vitest 194 全過;瀏覽器 `?seed=6` 灌測試卡逐項實測(見 DECISIONS)。未做:遠景 canvas 還不畫問題模組。

### 2026-11-01 UI 統一第一批

多米說 UI 不像同一個風格(兩代樣式並存:5 月 Heptabase 風的 App.css 與 10-29 只疊到部分元件的 theme-apple)。
照元件修不照畫面修,第一批七條:卡片右鍵選單 / 多選選單 emoji 換線條圖示、色票換藕荷系、卡片庫頂部按鈕與分頁對齊設定頁、
AI 圖示統一成對話框星火、時光機提示帶卡片標題且可點、中景建卡後鏡頭飛過去(取代拿掉「新卡片」鈕)、
拿掉連結數邊框分級、小地圖預設收合且收合時不畫。細節見 DECISIONS.md 同日第六條。

驗證:tsc / eslint / vitest 194 全過;瀏覽器 `?seed=6&links=1` 逐項實測。

### 2026-11-01 找路層第 1 期(中景標題固定字級)

多米拿三張截圖問外、中、近三層合不合理,分析寫成 [docs/lod-redesign-2026-11-01.md](./docs/lod-redesign-2026-11-01.md)(五期),
多米說「做第 1 期」:zoom 0.42 以下的 canvas 層改成地圖式畫法,框與色帶等比縮、標題固定 12px(新檔 `canvas/cardCanvasWayfinding.ts`)、
內文換灰線(新檔 `canvas/cardCanvasGreek.ts`),部件各自看螢幕尺寸決定畫不畫,沒有 0.2 那條硬邊界;`?lodold=1` 退回舊畫法對照。
細節與數字見 DECISIONS.md 同日條目。第 2 期(DOM 門檻 0.42 → 0.75、連線下沉 canvas、雙擊飛入編輯)與第 3 期(刪快照管線)等多米拍板。

驗證:tsc / eslint / vitest 全過(新增 cardCanvasGreek / cardCanvasWayfinding 兩支);`scripts/feel-probes/lod-shots.mjs`(seed=400)與
`lod-real-shots.mjs`(多米的 50 張卡,只進瀏覽器記憶體)截圖對照,`lod-perf.mjs` / `lod-real-perf.mjs` 幀時間新舊各跑多輪。

### 2026-11-01 找路層第 2 期(門檻 0.75、連線下沉 canvas、雙擊飛入)

多米說「做第 2 期」:DOM 層門檻 0.42 → 0.75(遲滯 0.72 / 0.78,`foveaIds.ts`),找路層標題 12px 在交界處剛好等於 DOM 的 16 × 0.75;
連線的幾何抽成 `link/linkGeometry.ts`,DOM 層照舊 SVG,找路層改由 `canvas/linkCanvas.ts` 一次 stroke(5000 張加連線鳥瞰平移
從每幀 180ms 回到個位數,數字見 DECISIONS);找路層補角標(`canvas/cardCanvasBadges.ts`:問題集 N/M、↩ n、草稿)與拉線落點框;
找路層的卡雙擊或選取後 Enter 都走 `jumpToCard`,飛到 zoom 1 置中再進編輯。細節與數字見 DECISIONS.md 同日條目。
第 3 期(刪快照管線)、第 4 期(鳥瞰地標、跨群組連線、懸停標題)等多米拍板。

驗證:tsc / eslint / vitest 220 全過(新增 linkGeometry / cardCanvasBadges 兩支);`lod-perf.mjs`(seed=5000&links=1 / 400)、
`lod-shots.mjs`(連線)、`lod-real-shots.mjs`(0.7 / 0.8 交界)、`lod-dblclick.mjs`(雙擊與 Enter 飛入)無頭實測;
`verify-batch3.mjs` 的 G1–G3 門檻數字跟著改。

### 2026-11-01 找路層收尾(交界處標題、探針、鳥瞰色塊實測)

多米說「讀 handoff,繼續往下做」,接第 2 期留下的小事:找路層標題的內距跟著幾何版位走、行高字重照 h1、基線照 CSS 的半行距排,
交界處 0.73–0.77 同一張卡 canvas 跟 DOM 的標題差在 1px 內(改前高 22px、左 7px;新探針 `scripts/feel-probes/lod-seam.mjs`);
`verify-batch3.mjs` 的框選與連線兩項、`verify-tier.mjs` 跟上 0.78 門檻(連線那項之前一直被靜默跳過)。
鳥瞰色塊照顏色收成 path,實測每幀反而慢 3ms,退回;profile 結果與下一刀候選(連線幾何快取、第 4 期)寫在 DECISIONS.md 同日條目。
第 3 期(刪快照管線)、第 4 期(鳥瞰地標、跨群組連線)仍等多米拍板。

驗證:tsc / eslint / vitest 220 全過;`lod-seam.mjs` 三個倍率、`verify-batch3.mjs` 十二項、`verify-tier.mjs` 無頭實測。

### 2026-11-01 找路層第 3 期(刪掉快照管線)

多米說「做第 3 期」:快照管線整套拿掉(前端七支 904 行、modern-screenshot、StorageAdapter 的 6 個快照方法、開機的快照 GC、
拖曳 / 選單的暫停旗標、HUD 的 snap 開關與進度條),遠景一律 canvas 即時畫;桌面版開機背景清一次舊的 `cardbox/snapshots/`。
`.cardbox-card` 加 `contain: layout paint style`;Rust 端從沒被呼叫的 `capture_card_region` 與 xcap / image 兩個 crate 一起拿掉。
html-to-image 留著(匯出在用)。400 張卡滾輪縮放超過 20ms 的幀從每組 6–54 幀變 0,10000 張打字 p95 沒退步。細節與數字見 DECISIONS.md 同日條目。

驗證:tsc -b / eslint . / vitest 222 / cargo check 全過;verify-batch3、verify-tier、lod-dblclick、lod-seam 無頭實測;
e2e 25 條裡 3 條紅(card-autofit、card-manual-height、smoke 小地圖),改動前的 HEAD 上同樣紅,是 11-01 新卡模板與小地圖收合之後過期的測試。

### 2026-11-01 找路層連線幾何快取

多米說「做連線快取」:新檔 `canvas/linkCurveCache.ts`,找路層的每條線記住世界座標的曲線、外框、箭頭角度,用三個 store 的 ref
判斷失效(拖一張卡只重算連到它的線),同一幀的去重改成條目戳記。5000 張 + 8600 條鳥瞰平移,連線 JS 每幀 3.2 → 2.2ms;
無頭的整幀時間被軟體光柵蓋過,A/B 在雜訊內。細節見 DECISIONS.md 同日條目。

驗證:tsc -b / eslint / vitest 230 全過;verify-batch3、lod-shots、拖卡與摺疊後線跟著走的截圖。

### 2026-11-01 多米實機回饋七項

- 滑鼠在卡片上滾輪不再縮放(預覽卡也一樣);觸控板雙指平移、Ctrl / ⌘ + 滾輪照舊
- 完成卡左側深色條拿掉(DOM 與 canvas 兩邊)
- 草稿卡虛線框改成不透明的灰,不再像一圈透明的框
- 群組右鍵選單:新卡片 / 問題集 / 空白卡片三種(走同一條建卡路,480 寬);「刪除群組」hover 改紅底白字
- 問題集的第一、二格跟新卡片一樣:App.css 一行殘留的選擇器把問題集整個編輯器塗成標題帶色、多了內距
- 結構層地標改成每張卡都是候選、不設上限(連入多的先放),中間撞了改放卡片正上方、正下方;標籤最多兩行,懸停提示也換行

驗證:tsc -b / eslint / lint:tokens / vitest 全過;無頭驗證滾輪三種情境、兩種卡的編輯器底色、草稿框色、群組選單項目與 hover 色;
lod-landmarks 真資料 zoom 0.1 每張卡都有標籤;e2e smoke / note-template / batch-b / c / undo / autofit / manual-height 31 條全綠。

### 2026-11-01 過期 e2e 三條修好

card-autofit、card-manual-height 改用「空白卡片」,斷言改看實際會捲的第二格;另補一條鎖住筆記卡封頂 720、筆記格自己捲。
smoke 的小地圖先斷言預設收合,點地圖鈕再看 canvas。batch-a A1 已經是綠的(另一個 commit 修過)。

### 2026-11-01 找路層第 4 期(結構層地標、跨群組連線、懸停標題)

多米選定:地標取連入最多 30 張、跨群組線用淡藕荷、「只畫跨群組」不做成設定。
- 新檔 `canvas/landmarks.ts`:卡片窄到不畫自己的標題(螢幕寬 < 64px)時,視口內連入數最高的卡掛 12px 標籤,貪婪去重疊,最多 30 張
- 新檔 `canvas/cardGroupCache.ts`:結構層(zoom < 0.133)群組內部的連線不畫,剩下的線改淡藕荷;選取或懸停的卡,它的線全部畫出來並強調
- 新檔 `canvas/HoverTitle.tsx` + `hoverTitleStore.ts`:游標停在沒標題的色塊上顯示標題,滾輪縮放時跟著重查
- 5000 張 + 8600 條鳥瞰平移,地標每幀約 0.3ms,連線那段跟改前一樣;細節見 DECISIONS.md 同日條目

驗證:tsc -b / eslint / vitest 238 全過;新探針 `lod-landmarks.mjs`(seed 與多米真資料各拍一張、懸停三個時間點)、
verify-batch3、lod-dblclick;e2e smoke / batch-a / c / d / perf-links 29 條全綠。

### 2026-10-31 多米五項需求批次

| 需求 | 做了什麼 |
|---|---|
| 卡片庫批量刪除 / 批量拖到白板 | tile 加勾選(Shift 一段、Ctrl 加減),選了出現動作列;拖一張會帶走整批 |
| 筆記卡三區強制劃分 | 標題釘上、原文面板釘下、中間筆記自己捲;面板標題列上下拖可調比例 |
| 問題集 | `- [?] 問題 [[卡片]]` 格式、卡片庫「+ 問題集」與篩選分頁、白板角標「問題集 1/4」 |
| 語音輸入 | 工具列麥克風 / Ctrl+Shift+M,Whisper 轉錄 + AI 整理;設定在 AI 引擎頁下半部 |

驗證:單元測試 167 過(新增 librarySelection / questionSet 兩支)。瀏覽器版實測多選刪除、兩格版位(放大編輯與白板卡)、問題集渲染與連線。語音只驗到「沒權限」的錯誤提示,桌面版實際錄音還沒跑。細節見 DECISIONS.md 同日條目。

同日第五輪(多米第三次實機試用):原文格高度改每張卡自己記、原文區不給把手、收合的原文橫滿、完成卡左側邊條畫全高、白板卡字級改 16 / 14 行高 1.6 段距 0、右鍵選單加「空白卡片」。細節見 DECISIONS.md 同日第五輪。

同日第六輪:問題集改「問答兩格」(多米選 A):沒答的在上、答過的自動搬到下格、點答過的跳答案卡;CardEditor 選單抽成 `useEditorMenus.ts`。細節見 DECISIONS.md 同日第六輪。

同日第七輪:問題集改成「問題模組」:照編號排、答了只換圖示不搬位、列距拉開、標題固定、問題列可拉線到卡片作答。細節見 DECISIONS.md 同日第七輪。

同日效能:多米回報白板「卡卡的」。用他的 51 張卡實測,zoom 0.5 平移 p90 15.9ms、超過 20ms 的幀 7/120;主因是 10-30 加的點陣底每幀重畫整個視口,其次是卡片進視口時一幀同時 mount 好幾張。改點陣底成 transform 圖層、卡片每幀最多進兩張後,p90 降到 8-9ms、慢幀 2/120。量測報告與前後數字在 [docs/perf-audit-2026-10-31.md](./docs/perf-audit-2026-10-31.md),決策見 DECISIONS.md 同日條目。接著做 C:InfiniteCanvas 不再整包訂閱相機(transform 直接寫 DOM、視口計算搬出 render),縮放最慢幀 60 → 25ms。單元測試 191 過、smoke / panel e2e 過;`batch-a.spec.ts` A1 原本就紅(工具列加了麥克風變 6 顆鈕,測試還寫 5)。

### 2026-10-29 改名藕記 + 蘋果風 UI

同日第二批:UX 五項(頂部工具列、最近編輯、放大編輯資訊欄、縮放控制、設定頁改版),細節見 DECISIONS.md。

對外名稱改「藕記」、logo 換蓮藕橫切面、主色換藕荷、外觀改蘋果風(新增 `src/app/theme-apple*.css` 兩檔疊加)。識別碼、productName、資料夾 `~/Topoi` 刻意不動,理由與待辦見 [DECISIONS.md](./DECISIONS.md) 同日條目。

### 2026-07-11 全面審查 + 修復執行

多代理審查全 repo 產出 [docs/audit-2026-07-11.md](./docs/audit-2026-07-11.md)(63 條發現:11 High / 32 Medium / 20 Low,每條經獨立代理開檔驗證),同日分批修復。對照表(commit → 發現 ID):

| commit | 範圍 | 發現 |
|---|---|---|
| `ab56ac1` | 匯出落地統一 saveFile.ts + block DnD 改 DOM 識別 | M17(+審查前未提交批次)|
| `1c3c9bb` | vitest 裝回 devDependencies + npm test | M27 |
| `c290bda` | 持久化非正常路徑資料保護 | H6 M7 M8 M9 M11 L5 |
| `142c4d2` | 關窗可靠 flush + 啟動失敗給出口 | H5 H7 |
| `a33890a` | 批次刪卡複合 undo + 批次 mutation + metadata 型別 | H2 H4 M3 M5 M6 M18 M26 L2 L3 |
| `e7b864b` | 單編輯器不變量 + code fence 語言 + IME 退出不丟字 | H8 H9 M14 M15 M16 M24 L6 L7 L9 |
| `2c504cc` | canvas 效能六連改 | H1 H3 M1 M2 L1 L10 |
| `853ea47` | 對話框搬 Rust 端 + single-instance + CSP | H11 M10 M13 M23 L13 L14 |
| `6908ca2` | embedding 搬出 index.json + RAG 接上 + 問 AI 可取消 | H10 M4 M19 M20 M21 M22 L11 L12 |
| `887dc83` | Esc 層級 + z-index 收斂 + App.css 清死碼 | M25 L15 L16 L17 L18 |
| `63b6ebb` | IME e2e + 單編輯器不變量測試 + CI | M30 M31 M32 L19 |
| (本批) | 死碼 gitSync/exportAll + AGENTS/README/CLAUDE/註解對齊 | M12 L8 M28 M29 L20(L4 拆檔提案待多米核准)|

63 條成立的發現全數處理完畢;另有 2 條在驗證階段被推翻,列在報告尾,避免日後重複懷疑。

### 2026-08-26 卡片分成筆記區 / 原文區(多米需求批次)

四件事一批做完,決策細節見 [DECISIONS.md](./DECISIONS.md) 同日三條:

| 需求 | 做了什麼 |
|---|---|
| 固定筆記模板 | 新卡 = 標題 + 子彈 + 虛線 + 展開中的「原文」toggle(`src/card/cardTemplate.ts`);新增 divider block(md 寫 `---`);新卡游標落在標題行 |
| 粗體字上不了螢光 | 行內解析改遞迴 + `***x***` 特判,任意 mark 組合都能 round-trip;近景與遠景兩支解析器同步改 |
| 畫重點卡片變高 | `<mark>` 的左右 padding 補等量負 margin,佔位寬度 0 差異,不再因重排多出行 |
| 原文與筆記各滑各的 | toggle body 加 `max-height + overflow`(summary sticky),wheel 用座標命中先讓給它 |
| 合併複製 | 「複製合併內容」固定剝掉原文區;位置順序改 XY-cut 版面閱讀順序(直行不再左右跳) |

驗證:單元測試 116 過(新增 inlineNest / stripSource / readingOrder 三支)、
e2e 53 過(新增 `e2e/note-template.spec.ts` 四條)。`ime.spec.ts:69` 仍紅 —— 這條在
本批次之前就紅,已對照 master 確認不是這批造成的。

### 2026-09-04 資料位置事故修復 + 原文區升格(v0.1.6)

**事故**:2026-09-02 覆蓋安裝 0.1.5,Windows 解除安裝把 `%APPDATA%	w.domi.cardbox`
整包刪掉 —— 筆記、記著自訂資料夾的 localStorage、還有專門防這件事的指標檔,
全在同一個資料夾一起消失,app 當成全新安裝 seed 了歡迎卡。

| 需求 | 做了什麼 |
|---|---|
| 從根本解決「更新後筆記不見」 | 預設資料位置搬到 `$HOME/Topoi/cardbox`,安裝程式碰不到;舊資料一次性自動搬遷(舊的不刪留備份);指標檔跟著搬出 blast radius,舊位置仍可讀 |
| 模板要固定分區 | 新增專用 `source` 區塊(原文區):標題列是不可編輯的 chrome、淡底色、自己的捲軸;標題留在捲動框外,所以捲原文時上半部筆記完全不動 |
| 舊卡自動升級 | `<summary>原文</summary>` 的既有 toggle 讀進來自動變成原文區 |
| Section 拉不大 | `MAX_WH` 5000 → 200000(原本的上限只是防呆,卻小到框幾十張卡就撞牆)|
| 其他 | 空標題顯示「標題」提示、原文區空白顯示「把原文貼在這裡」(不再露出英文 placeholder)|

驗證:單元測試 127 過(新增 `dataDirResolve.test.ts` 7 條把資料夾解析與搬遷的
每條路徑鎖住)、e2e 53 過。`ime.spec.ts:69` 仍紅,本批次之前就紅。

### 2026-09-11 筆記卡三區版位定型 + 草稿辨識(v0.1.7)

多米拿實際使用的截圖與一張 mockup 逐項對照,把筆記卡(標題 / 子彈 / 原文)的樣子定下來。

| 需求 | 做了什麼 |
|---|---|
| 打中文標題時「標題」提示字疊在組字上 | 提示字改看 slate-react `useComposing()`,IME 組字期間所有空區塊提示字先讓開(標題 / 原文區 / toggle)|
| 子彈跟標題之間莫名多一格 | 模板刪掉區塊間空行 —— parser 逐行解析,空行就是一個真的空段落 |
| 三區版位固定、分隔畫在 CSS | 模板拿掉可被刪的 `---`;子彈區與原文面板之間一條虛線畫在面板的 `::before`,刪不掉也不佔行 |
| 樣式對齊 mockup | 品牌綠圓點(第一層實心、子層空心、字色不變)、32px 標題無底線、淡綠標題列的原文面板、原文空段落壓矮、卡片圓角 12px;遠景 canvas 手繪版同步 |
| 一眼分出做完 / 沒做完 | 新增 `noteStatus.ts`:標題 + 子彈 + 原文都有字 → done,有原文區但缺一樣 → draft,沒原文區 → 不套。草稿卡虛線框 + 灰紙 + 右上「草稿」小字;遠景鳥瞰草稿是空心框、完成是實心塊。純從內容算,不存狀態 |
| 框選複製只要筆記 | `Ctrl+C` 接到 `copyCombinedCards`(原文區剝掉、照版面順序編號);編輯中 / 焦點在輸入框 / 圈到文字時不接管 |
| 左下 HUD 編輯時跑掉 | 畫布容器 `overflow: hidden → clip`。hidden 的容器會被 Slate 的 scrollIntoView 捲走,整個容器連 HUD 位移;clip 連程式都捲不動 |

驗證:單元測試 134 過(新增 `noteStatus.test.ts` 7 條)、`note-template.spec.ts` / `card-manual-height.spec.ts` e2e 過,
每一項都在瀏覽器對照過預覽與編輯兩個狀態。

**master CI 回綠(同日,發版後)**:連紅四版的兩顆雷一起拆掉 —— `ime.spec.ts` 第三條等的是
「組字中 Esc 退編輯」的舊行為(2026-07-17 起 Esc 在組字中是取消候選字),改成點空白讓編輯器
unmount 來驗 M14 flush;`rust (ubuntu-latest)` 從 8/16 加進來起就缺 xcap 依賴鏈的系統套件
(libpipewire-0.3 等),apt 清單補齊。三個 job 全綠。

## 已完成

### 階段 0 — 環境 + 骨架

- [x] 確認技術棧(見 DECISIONS.md)
- [x] 寫好 CLAUDE.md 規範文件
- [x] 寫好 PROGRESS.md(這個檔案)
- [x] 寫好 DECISIONS.md
- [x] Vite + React + TS 專案初始化
- [x] 安裝核心依賴(zustand, immer, rbush, slate, slate-react, slate-history, dexie, minisearch, @types/rbush)
- [x] 建立 src/ 目錄結構(按 CLAUDE.md 第 2.2 節),每個檔案 TODO 註解空殼
- [x] 跑得起來空白頁(全螢幕灰色背景,無 Vite logo)

### 階段 1 — 無限畫布 + 5000 張假卡片驗證效能

- [x] cameraStore:pan/zoom 狀態,zoomAt 以游標為錨
- [x] Viewport:screen↔world 座標轉換 + getVisibleBounds(含 padding)
- [x] spatialIndex:rbush 包裝,5000 張載入 ~3ms / 視口查詢 ~5μs
- [x] cardStore(階段 1 最小版,完整模型留階段 2)
- [x] useGestures:滾輪縮放(以游標為錨)+ 左鍵拖空白處平移
- [x] InfiniteCanvas:CSS transform 平移縮放,只渲染視口內卡片
- [x] CardView:純靜態 div + memo,onPointerDown/Move/Up 拖曳卡片
- [x] App.tsx:seed 5000 張假卡片
- [x] **關卡:5000 張卡片 60fps**(prod 建置 INP 19ms,75% idle,過關)

### 階段 2 — 卡片 CRUD + Slate 編輯 + 持久化

- [x] Card / CardPlacement 拆分(對齊 CLAUDE.md §2.3)
- [x] editingStore:全域唯一 editingCardId
- [x] 雙擊空白 = 新增卡片並進入編輯;雙擊卡片 = 進入編輯;Esc / 點空白 = 退出
- [x] markdown.ts:md ↔ Slate 段落轉換 + LRU(50)快取
- [x] ime.ts:useImeGuard 中日韓組字守衛(組字中跳過儲存)
- [x] CardEditor:Slate + slate-history,500ms 防抖寫回 store,unmount flush
- [x] Dexie schema(cards / placements)+ diff-based bulkPut autosave(1 秒 debounce)
- [x] 第一次開 app seed 三張歡迎卡;?seed=N flag 清空後 seed N 張假卡
- [x] **關卡:新增、編輯、拖曳、F5 重開後資料都還在 ✅**

附帶調整(階段 2 過程中發現並修正):
- 滾輪語意:白板=縮放、編輯卡內=卡片捲動、非編輯卡上=吃掉事件
- 中鍵拖曳=平移畫布(穿透卡片)
- 編輯一張時動別張卡 → 自動退出當前編輯(觸發 unmount flush)
- 拖曳卡片 z-index 高於普通卡,避免「鬼影感」
- pointermove 用 store 即時讀,避免 props closure 競態

### 階段 3 — 卡片連結

- [x] Link 資料模型({ id, fromId, toId, type, createdAt })
- [x] linkStore + db schema v2(自動沿用 v1 資料)
- [x] autosave 加 links diff(bulkPut + bulkDelete)
- [x] LinkRenderer SVG + 視口優化(只畫至少一端可見)
- [x] 拖線 UX:卡片 hover「→」handle、藍色虛線 ghost、drop 到目標建 link
- [x] 同方向重複 link 自動去重
- [x] 連線視覺改為立方貝茲(主軸水平/垂直自適應)
- [x] 點 link 選中(14px 透明 hit path)、Del/Backspace 刪除、Esc / 點空白取消選中
- [x] 歡迎卡片附帶示範連結

階段 3 暫不做(留階段 4 / 5):
- 盧曼編號自動生成(待語意搜尋一起做)
- 連線端點對齊卡片邊緣(目前中心到中心,留拋光)
- 多選 / 框選

### 階段 4 — 產品靈魂(搜尋 + 差異化 + 鳥瞰)

- [x] LOD scope B(Canvas 2D 中景渲染,推翻 2026-05-08 不做 LOD 決定)
  - 詳見 DECISIONS.md 2026-05-09
  - MIN_ZOOM 0.3 → 0.05,真正具備鳥瞰能力
  - DOM tier(可編輯) + Canvas tier(色塊唯讀),60px 螢幕寬閾值
- [x] Chunk J — MiniSearch 全文搜尋(右上永久搜尋框)
  - 即時搜尋、CJK 切詞、Ctrl/Cmd+K 全域聚焦
  - ↑↓ 預覽跳轉、Enter 進入編輯、Esc 清空
- [x] Chunk M — Minimap 鳥瞰圖(右下)
  - Canvas 2D 自動 fit 全部卡片
  - 灰色 dots = 卡片,藍色框 = 視口
  - 點 / 拖跳轉
- [x] Chunk N — 語意搜尋(本地 transformers.js)
  - Xenova/multilingual-e5-small,384 維、多語言、~110MB
  - lazy load:第一次切「語意」分頁才載模型
  - 背景 embedding,setTimeout 0 yield 主執行緒
  - Dexie schema v3 持久化 embedding
  - 搜尋框「全文 / 語意」分頁切換 + 進度徽章

階段 4 過程中拿掉 / 不做(以後若需要再加):
- 附近卡片面板(實測使用者覺得用不到)
- 時光機(實測使用者覺得用不到)
- 盧曼編號自動生成(目標還不明確)

### 階段 5 — 拋光(全做完)

- [x] Chunk O 卡片刪除 UI(後升級成右鍵自訂選單)
- [x] Chunk P 純 markdown 檔匯出(File System Access API + zip fallback)
- [x] Chunk Q 連線端點對齊卡片邊緣(rectBoundary)
- [x] Chunk R 卡片 Resize handles(右下角拖曳改 width/height)
- [x] Chunk S 完整 markdown 解析(WYSIWYG):
  - 區塊 shortcut: `# / ## / ### / - / > ` 行首觸發
  - 行內 shortcut:`**xxx**` `*xxx*` `` `xxx` `` 即時轉成結構化 mark
  - Tab / Shift+Tab 改 list-item indent
  - 編輯 / 預覽用同一份 mdToSlate + renderBlock(0 誤差)
- [x] Chunk T PDF / PNG 匯出(html-to-image + jspdf,lazy load)
- [x] Chunk U 多選 / 框選 + batch 操作(左鍵框選,Cmd 多選,Del 批次刪)
- [x] Chunk V 程式碼分割(主 bundle 110kB,Slate / jspdf / transformers 全 lazy)
- [x] Chunk W Playwright E2E(12 測試,~14 秒全過)

階段 5 額外做的:
- 極簡現代配色(冷灰 + 紫 #7c5cff,使用者提供色票)
- Slash menu(`/` 跳出選單,7 種 block 類型)
- 自訂右鍵選單(取代 native confirm)
- 重要度視覺改為純外框粗細 / 深淺(0.5px → 3px)
- 點一下卡片 = 進入編輯(Heptabase 風,區分 click vs drag)
- 白板左鍵框選、中鍵平移(Heptabase 風)

階段 5 過程中拿掉 / 失敗(以後若需要再加):
- 左側 gutter 把手(對齊不準,使用者請砍掉)
- 附近卡片面板(階段 4 已拿掉)
- 時光機(階段 4 已拿掉)

## 進行中

### 階段 6 — Heptabase 對齊(進行中)

批次 A — 編輯器 / 卡片 UI(完成):

- [x] A1 卡片頂部工具列 + collapse(v / ↗ / □ 三圖示;Dexie schema v4)
- [x] A2 Block 拖曳重排(按住任意處 + 4px threshold + IME 守衛)
- [x] A3 反向連結 Sidebar(右側 320px,Ctrl+\\ 切換,InfiniteCanvas 視口寬扣 sidebar)
- [x] A4 Tag chip + 自動偵測(extractTags + LRU 50,fence code block 排除)

批次 B — Markdown 解析(完成):

- [x] B0 拆 markdown.ts → markdown/{types,parser,serializer,cache,index}.ts
  + 後續再加 numbered.ts / table.ts / wikilinks.ts(對齊 §2.1 400 行上限)
- [x] B1 Numbered list(`1. ` 自動編號,序號渲染時重算,共用 indent / Tab)
- [x] B2 Todo list(`- [ ] ` 觸發,checkbox 即時切 checked、F5 仍勾)
  + 升級路徑:list-item 內行首打 `[ ]` + 空白也升 todo
  (因為 `-`+空白 會先被 BLOCK_SHORTCUTS 攔截變成 list-item)
- [x] B3 Table (GFM) — **退化方案**:Slate 巢狀 cell 在 IME / selection 邊界
  太多坑(§5.2 又禁止改 ime.ts),改成 void block + 內容存 raw md + 雙擊 textarea。
  仍能正確 round-trip。
- [x] B4 Highlight `==xxx==` inline mark
  + 修了既有 `addMark + insertText` 不繼承 mark 的 bug(改用 insertNodes 直接帶 mark)
- [x] B5 內嵌卡片連結 `[[id]]`
  - inline void node 'card-ref',紫色 chip,顯示目標卡 md 第一行 + 截 20 字
  - 編輯器打 `[[` 觸發 CardRefMenu(重用 searchFulltext,空 query 列最近編輯)
  - 點 chip → panToWorld + 進編輯
  - linkStore 加 'wikilink' type + replaceWikilinks(fromId, toIds) diff
  - save 流程同步抓 [[id]] 寫進 linkStore(過濾自身 / 不存在卡)

批次 B 驗收(`e2e/batch-b.spec.ts`,5/5 全綠;既有 16/16 全綠;total 21/21)
- [x] `npm run build` 通過
- [x] B1 `1. ` 自動編號
- [x] B2 todo 勾選 F5 仍勾
- [x] B3 slash → Table 3×3 出現
- [x] B4 `==重點==` 黃底 mark
- [x] B5 `[[` 跳搜尋,選一張卡 → 紫 chip 點跳轉

批次 C — 組織(完成):

- [x] C1 Section(框框版)
  - sectionStore + sectionGeometry(cardsInSection 用中心點落在框內;bboxOfPlacements 用於框選 → section)
  - SectionRenderer + SectionEditor:圓角矩形 + 左上 label,雙擊 label / 右鍵框 → 改名 / 6 色 chip / 刪除
  - Dexie schema v5 + autosave sections diff
  - Toolbar「+ Section」按鈕 + Ctrl+G 全域快捷鍵:selection ≥ 2 用 bbox+80 padding,否則視口中央 400×300
  - 拖 section label / 邊框 hit bar = 連同框內卡片 batchMove;用 window-level pointermove/up listener(避免 React 19 setPointerCapture 在 mouse emulation 下掉事件)
  - InfiniteCanvas 排除 section label 不啟動框選

- [x] C2 Tags + Journal sidebar 分頁
  - uiStore 加 sidebarTab 與 setSidebarTab;setSelectedTag 自動切到 tags 分頁 + 開 sidebar
  - RightSidebar 改寫成 Backlinks / Outgoing / Tags / Journal 四分頁
  - Tags:遍歷所有卡 extractTags 聚合,排序卡片數 desc + alphabetical;點 tag 展開卡片清單,scrollIntoView
  - Journal:列 metadata.journal === 'YYYY-MM-DD' 的卡,日期 desc;頂部「+ Today」按鈕
  - journal.ts:getTodayDateStr / findTodayJournalCard / ensureTodayJournal
  - Toolbar「Today」按鈕 + Ctrl+Shift+T 全域快捷鍵

批次 C 驗收(`e2e/batch-c.spec.ts`,4/4 全綠;既有 21/21 全綠;total 25/25)
- [x] `npm run build` 通過
- [x] 框選 2 卡 + Ctrl+G → section 出現,卡片仍在內
- [x] moveSection(50, 70)→ 框內 ≥ 2 卡 batchMove 成功
- [x] 打 #批次C測試 → Tags 分頁看到該 tag
- [x] Ctrl+Shift+T → 建 today journal,Journal 分頁出現此卡

批次 D — Tauri 化 + AI(完成):

- [x] D1 Tauri 化 + 共存資料層
  - 安裝 @tauri-apps/cli/api/plugin-{shell,fs,dialog};手動建 src-tauri/{Cargo.toml,build.rs,tauri.conf.json,src/main.rs,src/lib.rs,capabilities/default.json,icons/icon.png}(因 cargo 不在 PATH 沒跑 tauri init)
  - StorageAdapter 介面 + dexieAdapter(包既有 Dexie)+ fsAdapter(寫 $APPDATA/cardbox/cards/<id>.md + index.json)
  - migrate.ts:首次 Tauri 啟動偵測 IndexedDB 有資料 → 搬到 fs,寫 .migrated-from-dexie marker
  - db.ts 對外保留 loadAll/clearAll/getStorageAdapter,內部依 __TAURI_INTERNALS__ 分流
  - autosave / App.tsx hydrate / semantic.ts 全部改走 adapter
- [x] D2 問 AI(右鍵 → 新卡 + 自動連線)
  - claudeBridge.ts:Command.create('claude', ['-p', prompt]),isAiAvailable 判斷
  - AskAiModal.tsx:中央浮層 textarea + 思考中… + Ctrl+Enter 送出 + 串流預覽
  - 完成後 spawnAiCard:placement = 源卡右側 +400/+120 → addCard + addLink('manual') + 進編輯
  - CardContextMenu 加「問 AI…」項,web 版 disabled + tooltip
- [x] D3 多選 → AI 摘要
  - Toolbar selection ≥ 2 顯示「✨ 摘要 N 卡」按鈕,web 版 disabled
  - prompt = buildSummaryPrompt(cards),placement = bbox 上方 80px
  - addCard + 為每張源卡 addLink → 新卡 + 進編輯

批次 D 驗收(`e2e/batch-d.spec.ts` 3/3 全綠;既有 25/25 全綠;total 28/28)
- [x] `npm run build` 通過
- [x] D2 右鍵「問 AI」按鈕 disabled + tooltip
- [x] D3 多選 ≥ 2 → 摘要按鈕出現 + disabled + tooltip
- [x] D3 沒選時不顯示摘要按鈕
- [ ] `npm run tauri:dev` / `npm run tauri:build` — 卡關:此環境無 cargo,留給多米親跑

階段 6 全部批次(A-D)完成。

批次 E — 匯出 / 備份 / 雲端(完成,2026-06-24):

- [x] E1 多選依連結合併匯出(需求 2)
  - combinedExport.ts:選取子圖 in-degree 0 起點 → 前序 DFS,分支 / 孤立用畫布位置 y→x
  - 每張卡第一行當標題(md `#` / txt 純文字),正文不重複那行
  - 格式每次問(window.confirm:確定 .md / 取消 .txt);Tauri 走 dialog.save,web 下載
  - 按鈕在 MultiSelectToolbar「更多」popover;單元測試 combinedExport.test.ts 7/7 綠
- [x] E2 換電腦資料不變(需求 1,雲端資料夾 + 備份檔兩條都做)
  - dataLocation.ts:資料夾位置可指到 Google Drive 等同步資料夾(localStorage 覆寫 fsAdapter base)
  - backup.ts:整包 cards + index.json → .zip 匯出 / 匯入還原
  - DataMenu.tsx(LeftNav「資料 / 備份」入口);capabilities 加 dialog 權限
  - 細節見 DECISIONS.md 2026-06-24 兩條
  - ⚠ 待多米在裝 Rust 的機器 `npm run tauri:dev` 實測 dialog / 資料夾搬移 / 還原 reload

### 效能:10k 卡片面板與熱路徑優化(2026-07-02)

- [x] 卡片庫:tile 渲染上限 200 + 「顯示更多」;訂閱改 300ms 節流 tick
  (before:開面板 5100ms / 10000 tiles → after:336ms / 201 tiles)
- [x] TagLibraryPane + RightSidebar TagsPane:改用 extractCardTags(cardCache 12000,
  mdCache 2000 在 10k 卡會 LRU 互洗)+ 300ms 節流訂閱
  (before:Tag 庫開著打字 p95 109.5ms → after:64.2ms)
- [x] cardStore 加 placement delta 通道,spatialIndex 從每幀 O(n) ref-diff
  改 O(變動數)(10k 卡實測省 ~0.44ms/幀)
- [x] semantic:佇列空時停輪詢改事件喚醒(原本每 1.5s hash 全部 md);
  刪卡訂閱器加 cards ref 守衛(原本拖卡每幀掃一次 cache)
- [x] SearchBar 不再訂閱 placements(只在點擊 handler 用,改 getState)
- [x] 新增 e2e/perf-panels.spec.ts 三場景壓測(開卡片庫 / 面板開著拖卡 / Tag 庫開著打字)
- 驗收:perf-panels + perf-10000 + smoke + batch-b = 20 過 / 1 skip / 0 敗

第二輪(同日):
- [x] embedding 推理搬進 Web Worker(src/search/embedWorker.ts)
  - 原本 transformers.js 跑主執行緒,背景 embedding 每算一張卡咬住主執行緒幾十 ms
  - 結果用 transferable Float32Array 傳回;模型層錯誤會停背景迴圈避免無限重試
  - wiring 已在真瀏覽器驗過(worker spawn + 載入狀態 + 零頁面錯誤);
    模型推理全流程要在模型已快取的環境驗(多米桌面版)
- [x] App 啟動計時 log:`[startup] cards=N embedCache/load/hydrate/total`
  - console + Tauri 版寫到 `cardbox/startup-last.log`(覺得開機慢直接看這檔)
  - 桌面實測(真實資料 13 卡):total 37ms。fsAdapter loadAll 已是 100 批並行 IPC,
    未來 10k 卡估數秒級 — 等 log 顯示變慢再優化,不預先動(§5.5)
  - 坑:cardboxPath 的 rel 要含 `cardbox/` 前綴,少了會落在 fs scope 外被擋
- [x] 語意搜尋 Worker 版桌面全流程驗證 ✅
  - 透過 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 + CDP
    (playwright connectOverCDP)在真桌面 app 驗:模型載入 → 語意就緒 → 搜尋正常、
    零 pageerror。這招也解了「dev 視窗 topoi.exe 對不上安裝名」的截圖驗證死路
- ⚠ `npm run build` 在此環境 exit=127(中文路徑 vite build 既有問題,
  stash 掉本輪改動重跑同樣掛,與本輪無關;e2e 走 dev server)
  → 2026-07-03 已解:根因**不是中文路徑**,是 rolldown 1.0.0 對 embedWorker
  子建置靜默 crash。升 vite 8.1.3 修好,build script 恢復正規 `vite build`。
  細節見 DECISIONS.md 2026-07-03

### 編輯手感對齊 Heptabase(2026-07-02)

- [x] 單擊卡片直接進編輯,游標落在點擊的那個字(enterPoint + caretRangeFromPoint;
  反轉 8802dce 的「單擊選取」,Ctrl+點 / 框選 / toolbar / collapsed 仍是選取語意)
- [x] 首次進編輯零延遲:App 啟動 1.5s 後閒置預載 Slate chunk;
  Suspense fallback 改用 MarkdownView(跟預覽同一渲染,不再閃 raw markdown)
- [x] 打字頓挫根因修復:編輯中 + 拖卡中暫停 LOD 快照佇列(snapshotScheduler
  busy 閘門)。10k 卡打字 p95 48.0→22.5ms,max 749.7→25.9ms
- [x] 新增 e2e/perf-typing-profile.spec.ts(frame 分布 + CDP CPU self-time 排行,
  之後懷疑打字卡直接跑這支看熱點)
- [x] Ctrl+G 建 Section 重接到 useCanvasKeyboard(原 handler 死在沒掛載的 Toolbar.tsx)
- [x] e2e 舊債清完:A1 收合高度 42px、A3 sidebar Esc-close、D3 repoint 問 AI 鈕;
  A2 block 拖曳 / A4 卡面 tag chip 確認**功能已在重構中消失**(不是斷言過時),
  測試標 skip 等多米決定要不要重做 → 多米拍板兩個都重做,見下節
- 驗收:**全套 e2e 32 過 / 4 skip / 0 敗**

### 階段 6 批次 A 補做 — A2 / A4 重生(2026-07-02)

兩個功能在 6e48af0 拖曳大優化重構時被整組移除,PROGRESS 一直標完成沒人發現。
多米拍板重做,對應 e2e skip 拿掉當驗收。

- [x] A2 block 拖曳重排重做:**hover block 左側浮出 ⠿ 把手,只有把手能拖**
  - 不回復 4e2be4c 的「按住任意處 + 4px threshold」— 那版位移 ≥ 4px 就清原生
    selection,會跟 BubbleMenu 的「拖曳反白 → 格式選單」直接打架
  - 把手在 block wrapper 內 absolute 定位,對齊由 DOM 結構保證,
    避開階段 5 gutter 獨立圖層「對齊不準」的舊坑
  - 復用舊 blockDnd.ts 原樣(zustand store + dropTargetAtPoint + document 級
    IME 守衛,不動 ime.ts);新 src/card/editor/DraggableBlock.tsx,
    renderElement 外包一層(wrapper 是普通 relative div 不建 BFC,
    margin 照樣穿透摺疊,進出編輯零跳動不受影響)
- [x] A4 卡面 tag chip 接回 CardView:extractCardTags(卡片級快取)前 3 個 + +N,
  點 chip → setSelectedTag(自動開 sidebar Tags 分頁);CSS 本來就在
- [x] e2e:batch-a-dnd 兩條與 batch-a A4 的 skip 拿掉
  - A2 setup 改走「右鍵 → 新卡片」打三行(舊的 Ctrl+A 清種子卡
    會跟 enterPoint 游標落點(d8ba45f)非同步賽跑,約半數機率紅)
  - 「F5 後仍對」改成「退出編輯 → 預覽順序對 → 再進編輯仍對」
    (瀏覽器記憶體 adapter reload 必清空,同 smoke / batch-b 慣例)
- 驗收:**全套 e2e 35 過 / 1 skip(桌面版限定 F5 持久化)/ 0 敗;vitest 27 過;tsc 乾淨**

### 連線負載壓測(2026-07-03)

多米指出:之前 10000 卡的效能驗證是零連線假資料,LinkRenderer / linkStore
的成本沒被涵蓋。補量測,結論是**現有虛擬化已夠,不需要優化**(§5.5 量出來卡才修):

- [x] fakeData 加 `?links=1` flag:~1.6 萬條連線(1.5 條/卡鄰近互連 + 5 張 220 度樞紐卡)。
  不預設開——連線的 14px 隱形命中區會攔截「點空白處」,避免干擾既有 e2e
- [x] App 加 `window.__cardboxTest` 測試鉤子(僅 ?seed= 壓測模式掛上):
  panToWorld / linkCount / timeAddLink
- [x] 新增 e2e/perf-links.spec.ts 四場景,實測數字(headless、10k 卡 + 16k 線):
  - 平移:median 16.7ms(貼 vsync,等於沒掉幀)
  - 樞紐卡 220 條線進視口拖卡:median 16.9ms / p95 23.2ms
  - 鳥瞰 zoom 0.05(DOM 上 12112 條 SVG 線):median 16.4ms / p95 22.7ms
  - addLink 單次(O(全部連線) 索引重算):2.9ms — 在 500ms 防抖路徑上,不足一幀
- 候選優化「linkStore 索引改增量更新」**先不做**:2.9ms 不構成卡頓,
  等連線量級再上去(如 5 萬條)或 profile 顯示熱點再說
- 驗收:perf-links 4 過 + smoke 13 過 / 1 skip + perf-10000 過,0 敗

### 體檢收尾:規範債 / build / 桌面 e2e(2026-07-03)

多米要求全專案體檢後「全做」。效能面已量綠不動(§5.5),清的是債:

- [x] 死碼:刪 Toolbar.tsx(DECISIONS 2026-07-02 註記的清理債)與 CardLink.tsx 空殼
- [x] 拆檔守 §2.1:AiAssistantPanel 504→381(抽 ChatBubble.tsx / conversationScope.ts)、
  cardCanvasRenderer 410→291(解析半邊抽 cardMarkdownParse.ts)。純搬移零行為變更
- [x] **build 假綠修復**:根因不是中文路徑,是 rolldown 1.0.0 對 embedWorker 子建置
  靜默 crash 且 exit 0。升 vite 8.1.3 修好,刪掉全部繞路 workaround
  (node -e script、scripts/build.{cjs,mjs}、vite-build.sh、遮蔽 .ts 的 vite.config.js),
  `npm run build` 恢復正規 `tsc -b && vite build`。見 DECISIONS 2026-07-03
- [x] fs scope 文件對齊:scope 實際已收窄(**/cardbox 四條 + Rust 逃生門),
  DECISIONS 2026-06-24 補推翻紀錄
- [x] **桌面版 F5 持久化 e2e 補上**(smoke 最後一個佔位 skip 拿掉):
  - e2e/desktop-f5.spec.ts:CDP 連真 topoi.exe,dataDir 先指到臨時資料夾
    (不碰真資料,結束必還原),建卡 → F5 → 內容還在 + 磁碟上真有 .md
  - scripts/desktop-e2e.mjs 編排:`npm run test:e2e:desktop` 一鍵
    (啟動 tauri:dev 帶 remote-debugging → 等 CDP → 跑測試 → 收掉 app)
  - 實跑通過(44.4s);瀏覽器全套 39 過 / 1 skip(= desktop spec 自身的設計性跳過)

### UI 傻瓜化 + repo 清理(2026-07-05)

多米要求全專案體檢「哪裡可優化、UI 哪裡可以更傻瓜」後全做:

- [x] repo 清理:dist-retest / dist-test2~4 / dist-verify(107MB 建置驗證產物)
  移出 git 並刪除;.gitignore 補 dist-*/、*.bak、*.pid
- [x] 移除從未 import 的依賴 immer / remark-gfm / zundo(CLAUDE.md 技術棧同步改)
- [x] 歡迎卡重寫:舊卡教「雙擊白板建卡」但該操作 2026-06 已移除,新使用者照做
  第一步就失敗。改成四張(建卡編輯 / 手勢 / 連結整理 / 搜尋儲存),全部對齊現況
- [x] 快捷鍵總表面板:按 ? 或 LeftNav 問號鈕開啟(src/app/ShortcutsPanel.tsx)。
  Ctrl+G / Ctrl+\ / Ctrl+F / Ctrl+S 原本畫面上零入口。新增快捷鍵記得同步 GROUPS
- [x] 白板右鍵選單標快捷鍵(Ctrl+G / Ctrl+K / Ctrl+Shift+L);
  「Chat AI 助理」原本點了只彈 M2 佔位 Toast,改接真的 AiAssistantPanel
- [x] 滑鼠命中區加寬:拖線目標 24px 螢幕容差(空間索引擴框)+ 目標卡綠框高亮
  「放開就連到我」;resize 左右邊 8→14px;連線隱形點擊線 14→20px
- [x] 快速染色:卡片工具列加調色盤鈕、多選工具列把染色從「更多」拉成獨立鈕;
  色票抽成 src/card/cardColors.tsx 單一來源三處共用
- 驗收:build 過、vitest 31 過、e2e 40 過 / 1 skip(桌面版限定)/ 0 敗

### UI 打磨第四輪:重要度 / 聚焦 / 拖曳 / tag / 設定(2026-07-06 下午,多米逐項回饋)

八項回饋,含兩個問答(重要度方向、雲端同步機制),實作六項:

- [x] **重要度視覺改版(輕外框 + 柔和陰影)**:舊的「連線越多外框越粗越黑(2.5px 近黑)」
  多米覺得突兀。改成 `data-importance` 屬性 + CSS 驅動:輕灰階外框(不動 border-width
  避免 reflow)+ box-shadow 隨重要度變深(mid/high/top 三級)。重要卡「浮起感」而非刺眼。
  tier 改 none/low(1-2)/mid(3-5)/high(6-9)/top(10+)
- [x] **聚焦連線只亮「連出去」的**:`LinkRenderer` 的 focused 判定加 `links.get(id).fromId === editingId`,
  別人連進來的線一律淡出(原本進+出都亮)
- [x] **拖曳生卡改「剪下」**:原本複製,多米改成剪下(錯了 Ctrl+Z 復原,損失小)。
  `useSelectionDragOut.finishDragOut`:記 beforeMd → `Transforms.delete(editor, {at:range})` →
  afterMd → updateMd 來源 → 建卡 + 連線 → `setEditing(null)`(退出編輯,Ctrl+Z 才走全域 history)。
  新增 history action `dragOutCut`:一次 Ctrl+Z 復原「來源文字 + 新卡 + 連線」整組。
  `spawnCardFromText` 改回傳 {card,placement,link} 不再 setEditing;`dragOutCard.test.ts` 補 undo/redo 測試
- [x] **新手上路分頁**:設定 modal 加第一個分頁「新手上路」(`GettingStartedSettings`),
  四組操作對照(建卡編輯 / 移動縮放 / 連結整理 / 搜尋備份)+ 底部聯絡作者卡片
- [x] **聯絡作者卡片(參考圖 5)**:取代上一輪的 footer 連結,改成米白底卡片(標題 + 說明 + ↗),
  放在新手上路分頁底部,點擊 openExternal 到 domyweb.org/tools/topoi/
- [x] **卡片資訊面板:去橫向捲軸 + 管理標籤按鈕**:`.cardbox-card-info-panel` 加 `overflow-x:hidden`
  (原本 overflow-y:auto 讓瀏覽器把 x 也算 auto 冒出底部 bar);tag 區的 inline 輸入框換成
  「管理標籤」按鈕 → 開 `CardTagPicker`(參考圖 3 Heptabase Manage tags:搜尋 / 打勾切換 / 建新)
- [x] **Tag 庫搜尋 vs 新增分清楚**:搜尋框加放大鏡 icon + placeholder「搜尋現有標籤」;
  新增從「+」小方鈕改成「＋ 新增標籤」文字按鈕,兩者操作語意分明
- 問答(未改碼):
  - 重要度方向 → 多米選「輕外框 + 柔和陰影」(已實作)
  - 雲端同步「誰最新」→ 目前**沒有** app 層仲裁,靠雲端資料夾(Drive/Dropbox)自己同步檔案;
    不是「關閉上傳 / 開啟下載」。風險:兩台同時開、或開太快(雲端還沒下載完)可能蓋掉新版。
    見對話回覆,若要做 app 層 updatedAt 合併再開 chunk
- 驗收:tsc 乾淨、vitest 43 過(含 dragOutCut undo/redo);⚠ 此環境瀏覽器預覽 proxy 連不上 dev server
  (同 07-05 紀錄),UI 改動靠 tsc + 單元測試 + 多米 tauri:dev 目視

微調(2026-07-06 傍晚,承第四輪回饋):
- [x] 重要度視覺**改回原版**(灰階外框 1.5/2/2.5px):多米試了「輕外框+陰影」覺得原版好。
  拿掉 `data-importance` + CSS box-shadow,還原 `importanceStyle` inline border
- [x] **允許純數字標籤**(如 #123):拿掉 `tagOps.isValidTag` 與 `tags.ts` parseTags 的
  全數字擋阻。代價:內文若真寫 #1、#2 也會變 tag,多米評估可接受
- [x] **管理標籤按鈕移到標籤區下方靠左**(原本擠在標題右邊會擋到)
- [x] **點管理標籤時關掉卡片資訊面板**(避免兩層疊著亂):`CardTagPicker` 改由
  `cardTagPickerStore` 驅動、掛在 App 根層(不再掛 CardInfoPanel 底下,才不會被一起卸載);
  按鈕 onClick = open picker + close info panel
- 未改碼:雲端同步「誰最新」仍是待辦(見對話,可做輕量「偵測檔案較新→提示重載」護欄)

### UI 打磨第三輪:聚焦模式 + 選取拖曳生卡(2026-07-06,多米逐項回饋)

五項回饋,一次做四項(第一項是問答:重要度視覺見 `CardView.tsx` importanceTier + backlink badge):

- [x] **設定頁加「聯絡多米」**:`SettingsModal` footer 左側連結 → `openExternal(https://domyweb.org/tools/topoi/)`
- [x] **聚焦模式(編輯時自動啟用)**:某卡進編輯 → 周圍變暗、該卡亮、它相連的線加亮
  - `.cardbox-world` 加 `is-focus-mode` class;CSS `:not([data-editing='true'])` 淡化其他卡 / section
  - `CanvasLayer` 收 `focusMode` prop,遠景色塊層整體 opacity 0.28
  - `LinkRenderer` 讀 `editingCardId` + `linkIdsByCardId`:相連線綠色加粗 opacity 1,其餘 opacity 0.12
  - 動到保護檔 `InfiniteCanvas` / `CanvasLayer`(§5.2),已先問多米核准
- [x] **框選拖曳生新卡(對齊 Heptabase)**:選取文字 → BubbleMenu 左側 6 點把手 → 拖出卡外放開
  → 複製成新卡 + 自動連線 + 焦點移到新卡(多米選「複製 + 連線」)
  - `useSelectionDragOut`:`slateToMd(Editor.fragment)` 抓選取 → imperative ghost 跟游標 →
    window pointermove/up → 落點在來源卡外才建卡(`.cardbox-canvas` rect + `screenToWorld`)
  - `dragOutCard.ts` 純資料層(建卡 + `dragout_` 前綴連線 + setEditing);`dragOutCard.test.ts` 2 測試
  - BubbleMenu 只加把手(+15 行,仍 < 400);重邏輯全在新 hook,避開 §2.1
- [x] **Tag 面板 + 號換行**:`.cardbox-tag-toolbar` 改直排,搜尋框整寬、+ 號自成一行靠左
- 驗收:tsc 乾淨、vitest 43 過;聚焦模式 + 拖曳生卡在 dev server 實測通過
  (焦點類別 / 卡片 opacity 0.28 / 連線綠加粗 / 拖曳 ghost + 建卡 + 連線 + 焦點轉移都驗到)
- ⚠ 此環境瀏覽器預覽多分頁易凍結(同 07-05 紀錄),截圖驗證不可靠;上述靠 DOM eval 逐項驗

### UI 打磨第二輪 + 匯入強化(2026-07-05,多米逐項回饋)

多米開著 tauri:dev 邊用邊回饋,一輪一輪修。三個 commit:
`b4b30bb`(UI 批次 + resize)、`15edeea`(把手 SVG + 區塊選單)、`4e909ad`(匯入甜蜜區)。

編輯器 / 卡片手感:
- [x] **resize 卡頓修復**:`useCardResize` 漏接背景快照 busy 閘門。拖曳(`useCardDrag`)
  與編輯都會 `setSnapDragBusy` 暫停快照佇列,唯獨 resize 沒接 → 每幀改 width/height
  觸發 `useCardSnapshot` 重排、狂拍快照(每張 DOM→canvas 100~700ms)跟 reflow 搶主
  執行緒。補上同一支閘門即解。只動 `useCardResize.ts`(非保護檔,重用既有匯出)
- [x] **拖曳把手位移錯覺**:實測標題 x 座標在把手顯示前後都 33px,**根本沒動**。是
  ⠿ 淡入時右緣貼死文字左緣(都 33)造成錯覺。先讓圖示靠左留白;後直接把 unicode ⠿
  換成 6 點 SVG(`IconGrip`)——點字元在字型裡本來就偏上、跨字型不一致,SVG viewBox
  能精準置中;把手框高改 28px 對齊段落行高
- [x] **把手 hover 更明顯**:opacity 0.55→0.9、加中性灰底 + grab 游標;命中區維持
  貼齊文字(無 hover 死區)
- [x] **拖曳浮動預覽(ghost)**:新 `DragGhostPortal`,拖曳時 clone 被拖 block 的 HTML
  portal 到 body 跟游標走(掛 `.cardbox-card-body` 還原排版樣式)。`blockDnd` 加
  cursor/ghost 狀態;`DraggableBlock` 改**選擇性訂閱**(只訂 draggingPath/dropTarget,
  不訂 cursor)避免每次 pointermove 害卡內每個 block 重繪
- [x] **點把手叫區塊選單**:非拖曳的純點擊 → `BlockActionMenu`(刪除 + Turn into)。
  Turn into 重用 slash 的就地型別轉換(`SLASH_ITEMS`),排除結構型 table/toggle;
  刪最後一個 block 補空段落。`blockMenuStore` + 掛在 `CardEditor`

卡片工具列 / 圖示:
- [x] 移除工具列常駐調色鈕(2026-07-05 上午才加的),染色收進「⋯ 更多」選單
  (`CardContextMenu` 本來就有色票)+ 右鍵,常駐列更精簡
- [x] 問 AI 圖示:對話泡泡+加號 → ✨ sparkle 星芒(`IconAi`,LeftNav AI 助理共用)
- [x] 邊緣頁籤(LeftEdgeTab/RightEdgeTab):半透明白 → 品牌綠底 + 白箭頭 + 陰影,明顯

設定入口重整:
- [x] **踩到大坑:`LeftNav` 從沒被 render**。`App.tsx` 無 `<LeftNav/>`,git 全史查不到
  `<LeftNav`,`setSettingsTab` 全專案只有 LeftNav 呼叫 → **設定頁根本打不開**。
  一度把 LeftNav 掛上(icon bar),多米不要側邊欄形式 → **刪除 `LeftNav.tsx`**,
  設定齒輪改放**搜尋框右側**(整合進 `SearchBar` 的 input flex row,跟著置中搜尋框走,
  不被右側 AI 面板蓋到)。`IconGear` 抽進 `icons.tsx`
- [x] **快捷鍵表收進設定 modal**:`ShortcutsPanel.tsx` → `ShortcutsSettings.tsx`,
  當設定第三分頁(AI 供應商 / 資料與備份 / 快捷鍵)。`?` 鍵改開此分頁;
  `SettingsTab` 加 'shortcuts',移除 `shortcutsOpen`/`setShortcutsOpen`
- [x] 資料設定移除 Git/GitHub 同步整塊(雲端資料夾 + 備份 zip 已足夠)。
  `gitSync.ts` 模組留休眠(入口沒了)

匯入強化(甜蜜區,參考 `E:\AI NOTE` 的匯入實作,濾成符合純前端本機架構的):
- [x] **編碼偵測 + 亂碼修復**(`textDecode.ts`):讀 bytes 先試嚴格 UTF-8,失敗退
  Big5 / GB18030,用「可讀 CJK 多、控制字元少」打分挑對的;另修 UTF-8 被當 latin-1
  的雙重編碼(含中文,你好→ä½ å¥½)。字元範圍全用 charCodeAt 數值比對(避免字面控制字元)
- [x] **內容去重**(`dedupeAndReport.ts`):FNV-1a 內容雜湊,跟現有卡 + 同批比對,
  重複/空白略過
- [x] **匯入結果報告**:`ImportModal` 顯示「會匯入 N / 重複略過 K / 空白略過 L /
  編碼警告 M」+ 可展開明細。`parsers` 改回傳 `ParseOutput`(cards + warnings)
- [x] 新增 10 條單元測試(`textDecode.test.ts` / `dedupeAndReport.test.ts`),全套 41 過
- 不做:Readwise 匯入(甜蜜區第 4 項)——多米沒在用;PDF/OCR、DOCX(要新套件)也不做

其他:
- [x] `啟動 Cardbox.bat`:點兩下跑 `tauri:dev` 開桌面版(前後端)。用 `%~dp0` 不寫死
  中文路徑(避 cmd 讀中文路徑編碼雷);手動把 `%USERPROFILE%\.cargo\bin` 補進 PATH

⚠ 驗證限制:此環境開兩個 vite(tauri:dev 佔 5173、preview 被推到 5174)導致 Claude 的
瀏覽器預覽一直對不上 port / 凍結,**UI 互動無法自動截圖驗**。這輪改動靠 tsc + 真實
tauri:dev 的 HMR 無錯 + 單元測試 + 多米人工實測把關。

### 問 AI 三項強化 — 借鑑 llm-gateway 模組(2026-07-16)

- [x] 額度撞牆偵測:三後端統一 `AiUsageLimitError`(src/ai/errors.ts),
  claude/codex 錯誤輸出掃 usage limit 字樣 + 解析重置時間;OpenAI 429 同轉;
  看門狗逾時訊息補「可能是額度用盡」提示
- [x] CLI 禁工具:Rust 端 `claude -p --tools ""` 硬關 agentic 工具 +
  cliBridge 前導詞;問 AI 不再可能亂讀檔燒額度
- [x] codex CLI 第三供應商(多米核准):吃 ChatGPT 訂閱,設定頁三卡片。
  Rust 抽成 ask_cli.rs(claude/codex 共用 spawn/串流/取消),
  claudeBridge.ts 泛化成 cliBridge.ts(codex 走 exec --json 的 JSONL 解析)
- [x] 驗收:cargo check ✅、tsc ✅、vitest 72/72 ✅、vite build ✅、
  `claude -p --tools ""` 與 codex 原生 exe 全參數實測回「成功」✅
- 細節與取捨見 DECISIONS.md 2026-07-16

### Section 連線(對齊 Heptabase,2026-07-21)

連結端點從「只認卡片」擴成「卡片或 section 皆可」,卡↔section、section↔section
全支援。動的是 `Link` 資料模型(架構級,多米核准後動手):

- [x] `Link` 加 optional `fromKind`/`toKind`('card'|'section',省略=card)。
  既有資料與 wikilink 全不帶 kind → 自然向後相容;index.json 自動帶新欄位
- [x] linkStore 索引 `linkIdsByCardId` → `linkIdsByNodeId`(卡片 / section 的
  UUID 不撞,共用一張表);新增 `removeLinksForSection` + `linksForNode` helper
- [x] LinkRenderer:端點依 kind 查 placements 或 sections,`rectBoundary` 抽成吃
  通用 box;種子集合 = 視口內卡片 ∪ 全部 section;rAF tick 加訂 sectionStore
  (空框拖曳只動 sectionStore 也要重畫線)
- [x] 拖線:`linkDraft` 端點帶 kind;`useLinkDraftGlobal.findDropTarget` 判定順序
  卡片 DOM → section 邊框 → 容差卡 → 落在 section 框內;建 link 寫回 kind
- [x] SectionFrame 右上角拉線 handle + hover「放開就連到我」綠框高亮
- [x] 刪 section 級聯清線:`removeSection` history 帶 `affectedLinks`,undo 整組回來
- [x] §2.1 拆檔(多米核准):SectionRenderer 加 handle 後 422 行超標,
  抽 `SectionFrame.tsx`(SectionFrame + DragStrips + ResizeHandles + hexWithAlpha),
  SectionRenderer 只留容器,兩檔都 < 400。純搬移零行為變更
- [x] 驗收:tsc ✅、vitest 76/76 ✅(新增 `src/link/sectionLinks.test.ts` 4 條:
  kind 向後相容 / section 進反向索引 / removeLinksForSection 精準清 /
  刪 section 複合 undo-redo)、lint ✅
- ⚠ 瀏覽器預覽在此環境仍連不上 dev server(URL non-http,同 07-05 起紀錄),
  白板實際拖線互動留給多米 tauri:dev 目視

### 遠景(Canvas tier)層 z-order + 互動(2026-07-21,承 Section 連線後多米實測回饋)

多米在 tauri:dev 目視 Section 連線後回報四個遠景層問題,歸成兩組修:

- [x] **z-order 修正(問題 2 section 蓋色 + 問題 4 線蓋卡)**:根因是遠景卡片畫在
  最底層 CanvasLayer,section 半透明填色與連線都在其上 → 卡片被染綠、被線壓過。
  把 `<CanvasLayer>` 從 world 之前移到 world 之後(最上層):遠景色塊蓋過 section
  填色(填色只在卡片空隙露出 = 正確的背景效果)與連線(線收到卡下)。CanvasLayer
  對有 DOM 的近景卡本來就跳過不畫 → 近景零影響;pointerEvents:none 互動照樣穿透。
  只動 [InfiniteCanvas.tsx](src/canvas/InfiniteCanvas.tsx) 渲染順序(多米核准動保護區)
- [x] **遠景互動層(問題 1 遠景拖卡 + 問題 3 低 zoom 不能連線)**:根因是拖曳 / 拉線
  handle 都綁 DOM CardView,而 `zoom < 0.4` 時卡片全降級成 canvas 色塊、沒有 DOM
  ([useFoveaIds.ts:19](src/canvas/useFoveaIds.ts:19)),正好對上「41% 能連、35% 不能」。
  新增 [useCanvasTierPointer.ts](src/canvas/useCanvasTierPointer.ts):container 掛
  capture 階段 pointerdown,搶在 useBoxSelect 前判定——
  - 壓在 DOM 卡 / section / link → 放行(近景照舊)
  - rbush 命中遠景卡 → **平移拖曳 = 移動卡片**(整合選取多卡一起移 + movePlacements
    undo);**Alt + 拖 = 從遠景卡拉線**(直接複用 linkDraft,drop 已能靠 rbush 命中
    遠景卡);沒拖 = 選取該卡
  - 沒命中卡 → 放行給框選
  用 capture + stopPropagation 精準攔截,不動 useBoxSelect / useGestures。
  遠景手勢補進快捷鍵表([ShortcutsSettings.tsx](src/app/ShortcutsSettings.tsx))
- [x] 驗收:tsc ✅、vitest 76/76 ✅、lint ✅
- ⚠ 遠景拖卡 / Alt 拉線的實際手感一樣留多米 tauri:dev 目視(瀏覽器預覽此環境連不上)

### Section 連線第二輪:規則 + 匯出章節 + UI 盤點落地(2026-07-22,多米三項回饋)

- [x] **卡片不可連自己所在的 section**(多米指出圖1不對):新增
  [linkRules.ts](src/link/linkRules.ts) `isLinkPairAllowed` —— 卡片(中心在框內)↔
  該 section 雙向禁止、巢狀 section 互含禁止;同 section 內卡↔卡照常。
  findDropTarget 四條命中路徑全過此規則(hover 高亮與建線同步被擋);
  巢狀時內層被擋自動退外層。只擋新建,既有線不動(不悄悄刪使用者資料)
- [x] **合併匯出 section 當章節**(多米選定):排序核心抽成通用 `orderByEdges`,
  卡片層 `orderCardIdsByLinks` 委派(零行為變化,舊 8 測試鎖定)。新
  `orderCardIdsAsChapters`:選中卡按最內層 section 分組成單位(散卡各自一單位),
  卡→section / section→section / 跨單位卡→卡升格成單位邊,同套演算法排單位,
  章節內再排成員。`buildCombinedUnits`:md 章節 label 當 `#`、卡片降級 `##`,
  txt 用【label】,流水號跨章節連續;無 section 時退化成舊輸出一字不差
- [x] **Section label + 拉線 handle 遠景定尺寸**:zoom < 1 時 `scale(1/zoom)` 反向
  縮放,縮再遠 section 名都可讀、handle 都可點(空間記憶 anchor);zoom ≥ 1 不縮
- [x] **遠景 hover 游標提示**:useCanvasTierPointer 加 rAF 節流 pointermove 命中
  查詢,懸在遠景色塊卡上游標變 grab(此前無任何提示,沒人知道遠景能拖 / Alt 拉線)
- [x] **連線命中區改螢幕定寬 12px**(`vector-effect: non-scaling-stroke`):
  盤點時誤判「20px 螢幕命中區會攔截」——實際是世界座標,遠景縮到 3.8px 點不到線
  才是真問題。螢幕定寬讓遠景點得到、近景比舊 20 更不擋空白,零 re-render 成本
- [x] 驗收:tsc ✅、vitest 82/82 ✅(linkRules 3 條 + 章節匯出 3 條)、lint ✅
- 未做(多米未選):section 級連線改虛線區分

## 下一步(可選 — 朝 Heptabase 進一步對齊)

編輯器 / 卡片 UI:
- [x] Block 拖曳重排(2026-07-02 重生,hover ⠿ 把手版,見上節)
- [ ] 卡片頂部工具列(collapse / focus / sidebar 等)
- [ ] 卡片摺疊(只顯示標題)
- [ ] 反向連結(backlinks)右側 sidebar
- [x] Tag chip(`#tag` 自動偵測)(2026-07-02 重生,見上節)

Markdown 編輯:
- [ ] Numbered list(`1. ` 自動編號)
- [ ] Todo list(`- [ ]` checkbox)
- [ ] Table(GFM 表格)
- [ ] Toggle list(可摺疊段落)
- [ ] Highlight(`==xxx==`)
- [ ] 內嵌卡片連結(`[[id]]` chip)

組織:
- [ ] Section(白板上的群組框)
- [ ] Mindmap 渲染(連線多時樹狀排版)
- [ ] Journal(每日筆記)
- [ ] Tag 索引

AI 整合(用 Claude Code 訂閱,需先轉 Tauri):
- [ ] AI 對話卡(右鍵問 AI,回答存新卡)
- [ ] AI 摘要(多卡 → 摘要新卡)
- [ ] 轉 Tauri 桌面 app(資料改本機檔案,啟用 spawn claude CLI)

---

## 進度更新規則

- 每完成一個任務,把 `[ ]` 改成 `[x]`
- 進入新階段時,把「目前階段」改掉
- 卡關的事情寫在「卡關紀錄」(下方)

## 卡關紀錄

- 2026-05-10 批次 D:此開發環境無 Rust toolchain(cargo 不在 PATH),
  src-tauri/ 骨架是手動建的,`tauri init` / `tauri:dev` / `tauri:build` 留給多米
  在裝有 Rust 的機器上親跑。所有前端程式碼(adapter / claudeBridge / modal / toolbar)
  已寫好,e2e 在 web 版全綠;Tauri 版要等真的 build 起來才能驗。
  → 2026-06-24 已解:多米的 Windows 機器有 Rust,`npm run tauri:dev` 可正常 build & run。

- 2026-06-24 已解:`tauri:dev` 在 Windows 卡「載入中」。根因是 Tauri fs scope 的
  `$APPDATA` 變數比不到 canonicalize 後的實際路徑(框架層 bug,程式碼沒改壞,
  推測是離開兩個月期間 Windows / WebView2 / Tauri 自動更新所致)。
  解法:capabilities `fs:scope` 用 `**` + `fsAdapter` 改傳 `appDataDir()` 絕對路徑,
  純編碼函式拆到 `cardFileCodec.ts`。細節見 DECISIONS.md 2026-06-24。
  安全顧慮:`**` 偏寬,日後可收窄(見該決策的「何時推翻」)。

## 2026-12-30 同步資料夾

- [x] 版本判斷、快照讀寫、關窗與背景同步、衝突詢問、設定頁、舊用法搬家(細節見 DECISIONS 同日條目)
- [x] 單元測試模擬兩台輪流;Windows 實機用兩個假的家目錄跑過接上、載入、衝突選另一台、關窗寫出、停止同步
- [ ] 真的兩台電腦透過 Dropbox / OneDrive / Google 雲端硬碟跑一輪
- [ ] macOS 實機(雲端資料夾偵測、iCloud)
