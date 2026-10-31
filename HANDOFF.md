# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-11-01 07:00,找路層第 2 期留下的小事收完)

接上一份 handoff(handoff/archive/HANDOFF-2026-11-01-lod-phase2.md)的「做到一半的小事」,都在本機 master,**沒有 push**:

- `6ad4da1` 交界處標題對齊 DOM 的 h1:內距跟著幾何版位走、行高字重照 h1(19.2、700)、基線照 CSS 的半行距排。
  新探針 `scripts/feel-probes/lod-seam.mjs`,0.73 / 0.75 / 0.77 六張真卡的標題差都在 1px 內(改前高 22px、左 7px)。
- `185e960` verify-batch3 / verify-tier 跟上 0.78 門檻(框選兩層各測、連線改在 0.85 測、tier 改 G1 情境)。
- 鳥瞰色塊照顏色收成 path:實作後交錯 A/B 每幀慢 3ms(7.5 → 10.5ms),已退回,沒進 commit。

驗證基準:tsc 0 錯、eslint(src/canvas、src/link、scripts/feel-probes)乾淨、vitest 220 全綠、verify-batch3 ALL OK。
數字與 profile 在 DECISIONS.md 最後一條。

## 等多米決定的事

1. 第 3 期:刪掉整套快照管線(cardSnapshotCache / snapshotScheduler / snapshotPolicy / snapshotProgressStore /
   SnapshotPreloader / useCardSnapshot、modern-screenshot 與 html-to-image 兩個依賴、fsAdapter 的 snapshots 讀寫、
   啟動時清 cardbox/snapshots/),加回 `.cardbox-card` 的 `contain`。推翻 2026-05-11「snap 預設長存」,多米還沒點頭。
   快照現在只服務 0.72–0.8 之間還沒 mount 的卡;seed ≥ 300 時背景烤圖還會造成 700–900ms 的幀。
2. 連線幾何快取(這次 profile 找到的):找路層每幀對每條線重算 `resolveNodeBox` + `linkCurve`,平移縮放時世界座標根本沒變。
   以 placements / sections / links 三個 ref 當失效條件,5000 張 + 8600 條時 JS 每幀省 2–3ms。動 `src/canvas/linkCanvas.ts`,要先問。
3. 第 4 期:鳥瞰地標(連入最多的 30 張保留標題、貪婪去重疊)、鳥瞰只畫跨群組連線(光柵那 8.5ms 只有少畫線才省得掉)、懸停顯示標題。
4. 12px 標題在 Windows DPR 1 的螢幕夠不夠清楚,多米還沒實機看。字重這次改成 700(對齊 h1),可能比 600 好讀。
   要改就改 `src/canvas/cardCanvasWayfinding.ts` 的 `TITLE_PX`,行高會自動跟著算。
5. `?lodold=1` 對照開關(`WAYFINDING_OFF`)要留多久。

## 關鍵決策(別再爭)

- 三層保留,畫法改成地圖式:框、底色、色帶照 zoom 等比縮;標題固定螢幕字級;內文灰線。
- DOM 層從 0.75 起;找路層的卡靠 `useCanvasTierPointer` 互動(拖、選、Alt 拉線、雙擊飛入),沒有 hover 工具列與 resize 把手。
- 找路層的連線不能點、不能右鍵;要操作就拉近。找路層不貼快照。
- 找路層標題的位置跟著幾何版位走,基線用主字型的 fontBoundingBox 照 CSS 算。要動標題位置,先跑 `lod-seam.mjs` 看交界處。
- canvas 色塊不要收成一條大 path:Skia 光柵一條幾千個矩形的 path 比幾千次 fillRect 慢(實測 3ms)。

## 重要檔案

- docs/lod-redesign-2026-11-01.md:整體分析與五期計畫。
- src/canvas/cardCanvasWayfinding.ts、cardCanvasGreek.ts、cardCanvasBadges.ts、linkCanvas.ts:找路層。
- src/canvas/foveaIds.ts:門檻與遲滯(`highTierAt`)。src/link/linkGeometry.ts:SVG 與 canvas 共用的連線幾何。
- scripts/feel-probes/lod-*.mjs:lod-seam(交界處 canvas 對 DOM)與 lod-profile(每幀時間花在哪)是這次新增;
  lod-shots / lod-perf(seed)、lod-real-shots / lod-real-perf(多米真資料,只進瀏覽器記憶體)、lod-dblclick。各檔頭幾行是用法。

## 下一步從哪繼續

1. 讀這份,再讀 DECISIONS.md 最後一條。
2. 問多米上面 1、2 兩件(第 3 期刪快照、連線幾何快取)。兩件都動 `src/canvas/`,照 CLAUDE.md 5.2 先問。
3. 量效能:用 lod-perf / lod-real-perf 的 pan 幀距,不要看 HUD 的 draw ms;要找每幀時間花在哪,跑 `lod-profile.mjs`
   (CDP Profiler,self time 依函式加總,React 的 render 開銷往上找 src/ 裡的呼叫者)。改前改後要交錯跑,別只各跑一次。

## 這次的雜訊(別再踩)

- 5173–5176 有四個 Topoi 的舊 vite(前幾個會話留下的)。在舊的上面跑 lod-real-* 探針,`import('/src/store/cameraStore.ts')`
  拿到的模組實例跟 app 不是同一份(HMR 換過),panToWorld 沒效、HUD 停在 93%。用 preview_start 開新的(這次是 5177)。
- lod-seam 的滑鼠要停在頂部列:停在白板上會 hover 出 DOM 卡的工具列,字頂量到的是工具列圖示。
- 無頭 Chromium 的 canvas 是軟體光柵;鳥瞰加連線的 20ms 裡有 8.5ms 是光柵,桌面版 WebView2 走 GPU,主執行緒不付這筆。
- Bash heredoc 裡的 python 會吃掉反斜線(要寫進 JS 的 `\\d` 變成 `\d`),寫正規表示式用 Edit 工具。
- 機器上同時有好幾個別的專案的會話在跑,幀時間噪音大,改前改後要交錯跑、每組 3 輪。
