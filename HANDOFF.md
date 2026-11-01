# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-11-01 08:10,找路層第 3 期 + 連線幾何快取做完)

都在本機 master,**沒有 push**:

- 第 3 期刪快照管線(三個 commit,各自可以單獨 revert):`a08faf4` 管線本體、`8177464` 卡片 contain、`8061854` Rust 的
  capture_card_region 與 xcap。html-to-image 留著給匯出。桌面版開機會清舊的 `cardbox/snapshots/`(多米的資料夾本來就沒有)。
- `b985a3c` 連線幾何快取(`src/canvas/linkCurveCache.ts`):找路層每條線的曲線、外框、箭頭角度記在世界座標,用 store 的 ref
  判斷失效;同一幀去重改成條目戳記。5000 張 + 8600 條鳥瞰平移,連線 JS 每幀 3.2 → 2.2ms;無頭整幀時間被光柵蓋過,A/B 在雜訊內。

驗證基準:tsc -b、eslint、vitest 230、cargo check 全過;verify-batch3 ALL OK。數字在 DECISIONS.md 最後兩條。

**桌面版還沒實機跑過**(只有 cargo check 與瀏覽器版驗證)。下次 `npm run tauri:dev` 或發版前開一次,看啟動 log 沒有紅字、
卡片與連線照常顯示。

**同一個 checkout 有別的會話**:Windows UI 審查那條在改 `.uiux-win/` 與 App.css,已經自己提交了 `9291874`(沒碰到卡片的 contain)。
本機 master 現在領先 origin 13 個 commit。提交只 `git add` 自己的檔,不要 `git add -A`。
同一份狀態的 vibe 格式版在 `.vibe/HANDOFF.md`,兩份內容一致。

## 等多米決定的事

1. 第 4 期:鳥瞰地標(連入最多的 30 張保留標題、貪婪去重疊)、鳥瞰只畫跨群組連線(無頭量到光柵每幀 8.5ms,只有少畫線才省得掉)、
   懸停顯示標題。畫面長相要多米先想:地標選哪些卡、跨群組線用什麼顏色、要不要做成設定。
2. 12px 標題在 Windows DPR 1 的螢幕夠不夠清楚,多米還沒實機看(字重已改 700)。要改就改 `cardCanvasWayfinding.ts` 的 `TITLE_PX`。
3. `?lodold=1` 對照開關(`WAYFINDING_OFF`)要留多久。

## 順手可做的小事

- e2e 三條過期測試(改動前的 HEAD 上就紅,跟找路層無關):
  - `card-autofit-no-scrollbar`、`card-manual-height`:右鍵新卡打字,斷言卡片長高、編輯器 overflow 變 auto。新卡從 11-01 起套三格
    筆記模板、筆記格自己捲動,斷言要改成看筆記格(或改用沒有模板的卡)
  - `smoke`「Minimap 在內容超出視口時出現」:小地圖 11-01 起預設收合,測試要先點地圖鈕展開
- `batch-a` A1 原本就紅(工具列 6 顆鈕測試寫 5)。

## 關鍵決策(別再爭)

- 三層保留,畫法改成地圖式:框、底色、色帶照 zoom 等比縮;標題固定螢幕字級;內文灰線。DOM 層從 0.75 起。
- 找路層的連線不能點、不能右鍵;要操作就拉近。
- 找路層標題的位置跟著幾何版位走,基線用主字型的 fontBoundingBox 照 CSS 算。要動標題位置,先跑 `lod-seam.mjs`。
- canvas 色塊不要收成一條大 path:Skia 光柵一條幾千個矩形的 path 比幾千次 fillRect 慢(實測 3ms)。
- 快照不要撿回來。G1 卡在大量卡片時掉幀,先看 G3 mount 預算與 drawCard 快取;真要縮圖做 tile 快取(第 5 期)。
- 連線幾何快取靠 store 不可變更新;哪天改成就地修改物件,快取要改比座標值。

## 重要檔案

- docs/lod-redesign-2026-11-01.md:整體分析與五期計畫(第 1–3 期做完)。
- src/canvas/cardCanvasWayfinding.ts、cardCanvasGreek.ts、cardCanvasBadges.ts、linkCanvas.ts、linkCurveCache.ts:找路層。
- src/canvas/foveaIds.ts:門檻與遲滯(`highTierAt`)。src/link/linkGeometry.ts:SVG 與 canvas 共用的連線幾何。
- scripts/feel-probes/:lod-seam(交界處)、lod-profile(慢在哪)、lod-perf / lod-real-perf(多快)、perf-probe(DOM 層幀時間)、
  verify-batch3 / verify-tier(功能)。各檔頭幾行是用法。

## 下一步從哪繼續

1. 讀這份,再讀 DECISIONS.md 最後兩條。
2. 問多米要不要做第 4 期;動 `src/canvas/` 照 CLAUDE.md 5.2 先問。不做第 4 期的話,三條過期 e2e 是半小時內的事。
3. 量效能:pan 幀距用 lod-perf / perf-probe,慢在哪用 lod-profile;改前改後要交錯跑。無頭的整幀時間被軟體光柵主導,
   JS 層的改善要看 lod-profile 的 self time,別只看 p50。

## 這次的雜訊(別再踩)

- 5173–5176 有四個 Topoi 的舊 vite(前幾個會話留下的),在上面跑動態 import 的探針會拿到另一份模組實例。用 preview_start 開新的(這次 5177)。
- e2e 走正式版 build(playwright webServer 先跑 npm run build),打字效能在 60Hz vsync 下只看得出退步。
- Bash heredoc 裡的 python 會吃掉反斜線,寫正規表示式用 Edit 工具。
- `git stash push -u` 做 A/B 時要帶路徑(`-- <自己的檔>`),不然會把別的會話的改動一起收走。
