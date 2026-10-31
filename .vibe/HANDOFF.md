# Handoff: Windows UIUX 審查 → 四組修正 → 0.1.10 打包安裝實機驗證

> 產出時間:2026-10-31 09:08
> 前一會話的最後狀態,給下一個會話接續用

## ✅ 這次完成了什麼
- 用 domi-windows-control 審查藕記 UI/UX,19 條問題寫進 `.uiux-win/審查紀錄.md`(含做對的 8 條、待驗 10 條)
- 卡片加鍵盤路:Tab 停卡、Enter 進編輯、Esc 回卡、Space 選取;工具列在焦點與選取時常駐、點擊範圍外擴 32;icon 鈕補 aria-label(ea43568)
- 刪除一致化:七個入口全改「直接刪 + toast 復原」,庫裡沒 placement 的卡也進 history;history 新增 `undoSpecific`;toast 搬到底部置中(afcee79、b39aeb6)
- 啟動相機:記住上次位置(localStorage `cardbox.camera`),沒記錄才對齊整板;minimap 可收合、窄於 700 自動收(529b5c8、2dc44fc)
- 介面文字:右鍵與 slash 選單全中文(slash 留 `keywords` 英文別名)、歡迎卡過時句換掉、Section 改「群組」(ceeaa61、b39aeb6)
- 升版 0.1.10(五處同步)、`npm run tauri:build` 打出 NSIS + MSI、靜默安裝、用 WebView2 CDP(port 9223)驅動安裝版實機驗證,全部過;資料完整(卡片檔 51、placement 50)
- 單元測試 187 過;smoke、batch-c e2e 過

## 🚧 還沒做完 / 待決定
- 9px / 10px 字級共 18 處 — 卡在「中文最小字級」沒有規範,多米要定數字
- 加不加選單列、Ctrl+K 要不要兼指令面板 — 書上未判定爭論,多米選
- 要不要接 Windows 強調色(藕荷目前同時當品牌色與互動訊號)— 多米選
- 對比佈景主題、系統文字放大、觸控筆電 — 要人在實機上看,Agent 不能代驗
- 版本紀錄沒有(自動存檔會把改壞的也存進去)— 建議每天開機備份 `cardbox/` 留 7 份,沒動工
- Tab 在卡片之間的順序照 rbush 查詢順序,不是版面閱讀順序;方向鍵在卡間移動沒有 — 要動 `src/canvas/`,先問
- e2e `note-template.spec.ts` 第 63、124 行在這批之前就紅(`data-scroll-region` 期望 1、現在 2)— 多米定三格版位時的測試意圖,沒動
- `CardView.tsx` 377 行貼近 400 上限 — 下次加東西前先把徽章段抽 `CardBadges.tsx`
- 0.1.10 只是本機測試版,沒簽章、沒上 Store;要發正式版推 `v0.1.10` tag

## 📌 關鍵決策(這次定下來的,下次別再爭論)
- 刪除一律直接刪 + toast 復原,不跳確認框(W2-12:復原比確認框有用);toast 的「復原」走 `undoSpecific` 只撤那一筆
- 開機相機:記上次位置為主、對齊整板為備;不持久化到 index.json,只存 localStorage
- Section 對外叫「群組」,程式識別字與資料欄位不改
- 介面文字繁中,英文只留專有名詞(AI 供應商名);slash 用 `keywords` 保留英文別名
- 工具列按鈕不改 width/height(會動卡片版面、快照版本號要 +1),點擊範圍用 `::before` 外擴
- 安裝版驗證走 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223` + Playwright `connectOverCDP`;computer-use 權限工具認不得 Topoi/藕記,別再試
- 瀏覽器 dev 版驗證:背景分頁 `getComputedStyle` 會讀到舊值(工具列 opacity 讀 0 其實是 1),改看截圖或 `find`;Vite HMR 曾把 historyStore 快取成空模組、zustand store 變兩份,toast 不出現 → 重啟 dev server

## 📂 下個會話最重要的檔案
- `.uiux-win/審查紀錄.md` ← 19 條問題、每組修正紀錄、待驗清單,全在這
- `.uiux-win/lessons.md` ← 本機缺 domi-windows-review/core/tokens 三支 skill 等三條教訓
- `src/card/cardKeyboard.ts`、`src/card/CardView.tsx` ← 鍵盤路
- `src/card/deleteCards.ts`、`src/history/historyStore.ts`(`undoSpecific`)、`src/app/dialogStore.ts`(toast action)← 刪除一致化
- `src/app/cameraMemory.ts`、`src/canvas/fitCamera.ts`、`src/canvas/Minimap.tsx` ← 相機與 minimap
- `scripts/desktop-e2e.mjs` ← 安裝版 CDP 驅動的範本(驗證腳本在 scratchpad,沒進 repo)

## ⏭️ 下一步從哪繼續
1. 先讀 `.vibe/HANDOFF.md`(就是這份)和 `.uiux-win/審查紀錄.md` 的「待驗清單」
2. 多米決定三件事:中文最小字級的數字、要不要選單列 / 指令面板、要不要接 Windows 強調色
3. 定了字級就改 `App.css` 的 9px / 10px(18 處),再 +1 `CARD_STYLE_VERSION` 如果動到卡片
4. 多米自己在實機看對比主題(設定 → 協助工具 → 對比佈景主題)、文字大小 150%,把結果填回審查紀錄待驗表
5. 要發版:推 `v0.1.10` tag,CI 出 dmg 與 msix

## 🗑️ 這次會話的雜訊(下次別重新討論)
- 第一次審查說「800×600 開啟時歡迎卡在視口外」是錯的,那是瀏覽器分頁剛開的時序;真正問題是相機不持久化,已解
- 「對齊整板」在多米 50 張卡的白板上是 8% 鳥瞰,所以才改成記位置;別再把 fit 當預設
- 驗證期間「無法觀察主體,如何察覺?」那張卡 08:37 被重存一次(多了 manualHeight),內容完整,可能是 Enter/Esc 進出或多米自己拉高度
- 今天共 10 個 commit(ea43568 → 305fba9),工作區乾淨
