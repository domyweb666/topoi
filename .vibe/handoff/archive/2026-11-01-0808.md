# Handoff: 找路層收尾、第 3 期刪快照管線、連線幾何快取都做完(本機 master 領先 origin 13 個 commit,沒 push)

> 產出時間:2026-11-01 08:10
> 前一會話的最後狀態,給下一個會話接續用。根目錄的 HANDOFF.md 是 LOD 這條線一直在用的那份,內容跟這份一致。

## ✅ 這次完成了什麼
- 對齊找路層交界處的標題:zoom 0.73–0.77 同一張卡,canvas 與 DOM 的標題差在 1px 內(`6ad4da1`,新探針 `scripts/feel-probes/lod-seam.mjs`)
- 修好兩支過期探針:verify-batch3 的框選分 DOM 層 / 找路層各測一次、連線改在 0.85 測;verify-tier 改測 G1(`185e960`)
- 新增 `scripts/feel-probes/lod-profile.mjs`,用 CDP Profiler 看每幀時間花在哪(`18ab08d`)
- 刪掉整套快照管線(第 3 期,`a08faf4`):前端七支 904 行、modern-screenshot、StorageAdapter 6 個方法、開機快照 GC、
  拖曳 / 選單的暫停旗標、HUD 的 snap 與進度條。桌面版開機會清舊的 `cardbox/snapshots/`(有單元測試鎖住只動那個資料夾)
- `.cardbox-card` 加 `contain: layout paint style`(`8177464`)
- 拿掉 Rust 從沒被呼叫的 `capture_card_region` 與 xcap / image 兩個 crate(`8061854`)
- 新增找路層連線幾何快取 `src/canvas/linkCurveCache.ts`,鳥瞰 5000 張 + 8600 條時連線 JS 每幀 3.2 → 2.2ms(`b985a3c`)
- 更新 DECISIONS / PROGRESS / 根目錄 HANDOFF(`ac15665`、`d89a8a9`)

## 🚧 還沒做完 / 待決定
- **沒 push**:本機 master 領先 origin 13 個 commit(包含上一個會話的第 1、2 期、另一個會話的 `9291874`)。多米沒說要推,別自己推
- **桌面版沒實機跑過**:第 3 期與快取只有 cargo check 和瀏覽器版驗證。發版前要 `npm run tauri:dev` 開一次,看啟動 log 沒紅字、卡片與連線正常
- **第 4 期等多米定畫面長相**:鳥瞰地標(哪些卡保留標題)、鳥瞰只畫跨群組連線(線的顏色、要不要做成設定)、懸停顯示標題。
  鳥瞰連線的光柵(無頭量到每幀 8.5ms)只有少畫線才省得掉
- **12px 標題在 Windows DPR 1 夠不夠清楚**:多米還沒實機看(字重已改成 700)
- **`?lodold=1` 對照開關要留多久**:沒定
- **三條過期 e2e**(改動前的 HEAD 上就紅,不是這次弄壞的):
  - `card-autofit-no-scrollbar`、`card-manual-height`:新卡 11-01 起套三格筆記模板、筆記格自己捲動,斷言還在看整張卡長高與編輯器 overflow
  - smoke「Minimap 在內容超出視口時出現」:小地圖 11-01 起預設收合
  - 另外 batch-a A1 原本就紅(工具列 6 顆鈕,測試寫 5)

## 📌 關鍵決策(這次定下來的,下次別再爭論)
- 三層保留、地圖式畫法;DOM 層從 0.75 起(遲滯 0.72 / 0.78);找路層的連線不能點,要操作就拉近
- 找路層標題的位置跟著幾何版位走,基線用主字型的 fontBoundingBox 照 CSS 算;要動標題位置先跑 lod-seam
- canvas 色塊不要收成一條大 path:Skia 光柵一條幾千個矩形的 path 比幾千次 fillRect 慢(實測每幀多 3ms)
- 快照不撿回來;真要縮圖做 tile 快取(第 5 期)
- 連線快取靠 store 的不可變更新,每筆記「對哪一份 Map 驗過」;哪天 store 改成就地修改物件,快取要改成比座標值
- html-to-image 留著,PNG / PDF 匯出在用

## 📂 下個會話最重要的檔案
- DECISIONS.md 最後三條(找路層收尾、第 3 期、連線幾何快取)
- docs/lod-redesign-2026-11-01.md ← 五期計畫,第 1–3 期做完;第 4 期的構想在「結構層」與「連線分三段」兩節
- src/canvas/CanvasLayer.tsx、cardCanvasWayfinding.ts、linkCanvas.ts、linkCurveCache.ts、foveaIds.ts
- scripts/feel-probes/lod-seam.mjs、lod-profile.mjs、lod-perf.mjs、perf-probe.mjs、verify-batch3.mjs(各檔頭幾行是用法)
- e2e/card-autofit-no-scrollbar.spec.ts、e2e/card-manual-height.spec.ts、e2e/smoke.spec.ts(要修過期測試時)

## ⏭️ 下一步從哪繼續
1. 讀這份,`git log --oneline -3` 看到 `9291874` 或更新的在最上面,`git status` 乾淨
2. 問多米走哪條(兩條都不用重新分析):
   - A. 第 4 期:先問三件事 —— 鳥瞰地標留幾張、怎麼挑(設計文件建議連入最多的 30 張,貪婪去重疊)?跨群組連線用藕荷還是灰?
     「只畫跨群組」要不要做成設定?多米答完就算 CLAUDE.md 5.2 問過了,照設計文件第 4 期做,新檔 `src/canvas/landmarks.ts`
   - B. 修三條過期 e2e:先跑
     `npx playwright test e2e/card-autofit-no-scrollbar.spec.ts e2e/card-manual-height.spec.ts e2e/smoke.spec.ts --retries=0`
     看現況;前兩條把斷言改成看筆記格(或改用沒有模板的卡),smoke 那條先點右下的地圖鈕展開再斷言
3. 量效能:pan 幀距用 lod-perf / perf-probe,慢在哪用 lod-profile;改前改後交錯跑,`git stash push -u -- <自己的檔>` 一定帶路徑

## 🗑️ 這次會話的雜訊(下次別重新討論)
- 鳥瞰色塊收成 path 已經試過、量過、退回,別再試
- 無頭 Chromium 是軟體光柵,鳥瞰加連線每幀 20ms 裡 12ms 是光柵;JS 層的改善看 lod-profile 的 self time,別期待整幀 p50 會變
- 5173–5176 掛著四個舊 vite,在上面跑動態 import 的探針會拿到另一份模組實例;用 preview_start 開新的
- 同一個 checkout 有別的會話在跑(這次是 Windows UI 審查那條,改 `.uiux-win/` 與 App.css),提交只 add 自己的檔,不要 `git add -A`
- Bash heredoc 裡的 python 會吃掉反斜線,寫正規表示式用 Edit 工具
