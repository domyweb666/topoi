# Handoff: 10k 卡效能優化全套落地(面板/熱路徑/Worker),e2e 舊債仍 8 紅

> 產出時間:2026-07-02 13:10
> 前一會話的最後狀態,給下一個會話接續用

## ✅ 這次完成了什麼(3 commits,已驗收)

- **`8f35206` perf: 10k 卡面板與熱路徑優化**
  - 卡片庫 tile 上限 200 +「顯示更多」;訂閱改 300ms 節流 tick(開面板 5100ms→336ms,tiles 10000→201)
  - TagLibraryPane + RightSidebar TagsPane 改用 extractCardTags(12k cache)+ 節流(打字 p95 109.5→64.2ms)
  - cardStore 加 placement delta 通道,spatialIndex 每幀 O(n) diff → O(變動數)
  - semantic 佇列空停輪詢改事件喚醒;刪卡訂閱器加 cards ref 守衛
  - SearchBar 不再訂閱 placements
  - 新增 `e2e/perf-panels.spec.ts` 三場景壓測鎖回歸(before 數字是用 git worktree 在 HEAD 跑同套測試量的)
- **`8f41b29` semantic: embedding 推理搬進 Web Worker**(`src/search/embedWorker.ts`)
  - 主執行緒不再被推理咬住;模型層錯誤會停背景迴圈防無限重試
- **`200aa49` app: 啟動計時寫 `cardbox/startup-last.log`**
  - 桌面實測(真實資料 13 卡)total 37ms,啟動目前無效能問題
  - 語意搜尋 Worker 版已在**真桌面 app** 全流程驗過(模型載入→就緒→搜尋,零 pageerror)

## 🚧 還沒做完 / 待決定

- **e2e 舊債(上上個會話的對齊,本會話重跑仍 8 紅 4 綠)**:
  - batch-a A1:摺疊高度斷言 `52px` → 現值 42(COLLAPSED_HEIGHT,CardView.tsx)
  - batch-a A3 / A4、batch-a-dnd A2 ×2:dblclick 對齊改了但還有別的斷言過時,要逐條看 error-context
  - batch-c C1 ×2:**Ctrl+G 建 section 是真功能回歸**(handler 困在沒掛載的死碼 `src/app/Toolbar.tsx:63`),等多米決定:重接快捷鍵 or 放棄。別改測試蓋掉
  - batch-d D3 ×1:「摘要」按鈕改名「✨ 問 AI」搬進 MultiSelectToolbar(line ~261),選擇器 + title 斷言要 repoint
- **拖曳暫態層**(效能最後一塊):拖卡每幀仍複製整份 placements Map(10k 卡 ~0.57ms/幀)。多米用桌面版覺得拖卡不順再做,架構級改動(動 canvas/ 要先問)

## 📌 關鍵決策(這次定下來的,下次別再爭論)

- 效能優化只做有 profile 證據的;啟動載入(fsAdapter 已是 100 批並行 IPC)等 startup-last.log 顯示變慢再動
- `npm run build` 在此機 exit=127 是「中文路徑 + vite build」既有環境問題(stash 掉新改動重跑同樣掛),與程式碼無關;e2e 走 dev server。要出正式版時再處理(候選解:搬英文路徑)
- 綠燈基準 = smoke + batch-b + perf-10000 + perf-panels(20 過/1 skip),動效能相關程式後跑這套
- **桌面版自動化驗證新招**:`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 npm run tauri:dev` + playwright `connectOverCDP('http://localhost:9222')`,可讀 console/跑 JS/點 UI。解掉「dev 視窗 topoi.exe 對不上安裝名 Cardbox」的授權死路
- `cardboxPath(rel)` 的 rel **必含 `cardbox/` 前綴**,否則解到 scope 外被靜默 forbidden

## 📂 下個會話最重要的檔案

- `e2e/batch-a.spec.ts`、`e2e/batch-a-dnd.spec.ts`、`e2e/batch-c.spec.ts`、`e2e/batch-d.spec.ts` ← 8 紅在這,test-results/ 有各自 error-context.md
- `src/app/Toolbar.tsx:63` ← Ctrl+G handler 困在死碼(多米決策點)
- `src/app/MultiSelectToolbar.tsx` ← D3 repoint 目標
- `e2e/perf-panels.spec.ts` ← 新壓測(參考範式)
- `src/search/embedWorker.ts` + `src/search/semantic.ts` ← Worker 橋接
- `PROGRESS.md`「效能:10k 卡片面板與熱路徑優化」段 ← 本輪完整記錄

## ⏭️ 下一步從哪繼續

1. 先讀這份 HANDOFF.md。
2. **先跟多米確認 Ctrl+G**:重接(把 handler 搬到有掛載的地方,如 useCanvasKeyboard)還是放棄快捷鍵(備援:右鍵空白→Section 還在)。這決定 batch-c 兩紅怎麼修。
3. 修 batch-a A1(52→42)、batch-d D3(repoint 問 AI 按鈕),再逐條看 batch-a/A3/A4/dnd 的 error-context 修過時斷言。目標:12/12 綠。
4. 全綠後問多米要不要清 `Toolbar.tsx` 死碼(§5.3 未經同意不刪)。

## 🗑️ 這次會話的雜訊(下次別重新討論)

- tauri:dev 背景啟動時管線別接 `head`(SIGPIPE 會把 cargo/app 一起帶走);vite 埠被殘骸佔走會跳 5174 但 devUrl 寫死 5173 → 視窗載空頁,先 taskkill topoi 再起
- perf 測試的 before 數字已量到手寫進 commit message,不用重量
- 多米真實資料只有 13 張卡,啟動效能短期內不會是問題
