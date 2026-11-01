# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-11-01 08:00,找路層第 3 期做完)

多米說「做第 3 期」,快照管線整套刪掉。三個 commit,各自可以單獨 revert,都在本機 master,**沒有 push**:

- `a08faf4` 刪快照管線:前端七支 904 行、modern-screenshot、StorageAdapter 的 6 個快照方法、開機快照 GC、拖曳 / 選單的暫停旗標、
  HUD 的 snap 開關與進度條。draw ms 搬到 `src/canvas/canvasDrawStats.ts`。桌面版開機背景呼叫 `fsAdapter.removeLegacySnapshots()`
  清掉舊的 `cardbox/snapshots/`(單元測試鎖住只動那個資料夾)。
- `8177464` `.cardbox-card` 加 `contain: layout paint style`。
- `8061854` Rust 拿掉從沒被呼叫的 `capture_card_region` 與 xcap / image 兩個 crate。

html-to-image 留著(`persistence/export.ts` 的 PNG / PDF 匯出在用)。多米的 ~/Topoi/cardbox 本來就沒有 snapshots/,開機清理對他是空動作。

驗證基準:tsc -b、eslint .、vitest 222、cargo check 全過;verify-batch3 ALL OK;400 張卡滾輪縮放超過 20ms 的幀從 6–54 變 0;
10000 張打字 p95 17.6 → 17.7(60Hz vsync,雜訊內)。數字在 DECISIONS.md 最後一條。

**桌面版還沒實機跑過**(只有 cargo check 與瀏覽器版驗證)。下次 `npm run tauri:dev` 或發版前要開一次,看啟動 log 沒有紅字、
卡片照常顯示。

## 等多米決定的事

1. 連線幾何快取:找路層每幀對每條線重算 `resolveNodeBox` + `linkCurve`,平移縮放時世界座標根本沒變。以 placements / sections /
   links 三個 ref 當失效條件,5000 張 + 8600 條時 JS 每幀省 2–3ms。動 `src/canvas/linkCanvas.ts`,要先問。
2. 第 4 期:鳥瞰地標(連入最多的 30 張保留標題、貪婪去重疊)、鳥瞰只畫跨群組連線(光柵那 8.5ms 只有少畫線才省得掉)、懸停顯示標題。
3. 12px 標題在 Windows DPR 1 的螢幕夠不夠清楚,多米還沒實機看(字重已改 700)。要改就改 `cardCanvasWayfinding.ts` 的 `TITLE_PX`。
4. `?lodold=1` 對照開關(`WAYFINDING_OFF`)要留多久。

## 順手可做的小事

- e2e 三條過期測試(改動前的 HEAD 上就紅,跟第 3 期無關):
  - `card-autofit-no-scrollbar`、`card-manual-height`:右鍵新卡打字,斷言卡片長高、編輯器 overflow 變 auto。新卡從 11-01 起套三格
    筆記模板、筆記格自己捲動,斷言要改成看筆記格(或改用沒有模板的卡)
  - `smoke`「Minimap 在內容超出視口時出現」:小地圖 11-01 起預設收合,測試要先點地圖鈕展開
- `batch-a` A1 原本就紅(工具列 6 顆鈕測試寫 5),之前的 handoff 就記過。

## 關鍵決策(別再爭)

- 三層保留,畫法改成地圖式:框、底色、色帶照 zoom 等比縮;標題固定螢幕字級;內文灰線。DOM 層從 0.75 起。
- 找路層的連線不能點、不能右鍵;要操作就拉近。
- 找路層標題的位置跟著幾何版位走,基線用主字型的 fontBoundingBox 照 CSS 算。要動標題位置,先跑 `lod-seam.mjs`。
- canvas 色塊不要收成一條大 path:Skia 光柵一條幾千個矩形的 path 比幾千次 fillRect 慢(實測 3ms)。
- 快照不要撿回來。G1 卡在大量卡片時掉幀,先看 G3 mount 預算與 drawCard 快取;真要縮圖做 tile 快取(第 5 期)。

## 重要檔案

- docs/lod-redesign-2026-11-01.md:整體分析與五期計畫(第 1–3 期做完)。
- src/canvas/cardCanvasWayfinding.ts、cardCanvasGreek.ts、cardCanvasBadges.ts、linkCanvas.ts:找路層。
- src/canvas/foveaIds.ts:門檻與遲滯(`highTierAt`)。src/link/linkGeometry.ts:SVG 與 canvas 共用的連線幾何。
- scripts/feel-probes/:lod-seam(交界處)、lod-profile(慢在哪)、lod-perf / lod-real-perf(多快)、perf-probe(DOM 層幀時間)、
  verify-batch3 / verify-tier(功能)。各檔頭幾行是用法。

## 下一步從哪繼續

1. 讀這份,再讀 DECISIONS.md 最後一條。
2. 問多米上面「等多米決定」的 1、2。都動 `src/canvas/`,照 CLAUDE.md 5.2 先問。
3. 量效能:pan 幀距用 lod-perf / perf-probe,慢在哪用 lod-profile;改前改後要交錯跑。要拿改動前的版本對照,而改動刪了套件,
   用 `npm install --no-save <套件>` 暫裝、`git stash push -u` 量完 `git stash pop --index`,再 `npm uninstall --no-save` 清掉。

## 這次的雜訊(別再踩)

- 5173–5176 有四個 Topoi 的舊 vite(前幾個會話留下的),在上面跑動態 import 的探針會拿到另一份模組實例。用 preview_start 開新的(這次 5177)。
- e2e 走正式版 build(playwright webServer 先跑 npm run build),打字效能在 60Hz vsync 下只看得出退步。
- Bash heredoc 裡的 python 會吃掉反斜線,寫正規表示式用 Edit 工具。
- 刪檔與改 import 之間 vite 會印幾條「Failed to load url」,是編輯途中的空檔,改完重新載入就沒了。
