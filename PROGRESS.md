# PROGRESS.md — Cardbox 開發進度

> 這個檔案記錄專案目前進度。Claude Code 在開始任務前應該讀這個檔案了解狀態。

## 目前階段

**階段 2 完成,待進入階段 3**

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

## 進行中

(無 — 等使用者下指令進入階段 3)

## 下一步(階段 3)

- [ ] 拖線建立卡片連結
- [ ] linkStore + LinkRenderer(SVG 連線)
- [ ] 盧曼編號自動生成(可選功能)
- [ ] 連結資料併入 Dexie schema(version 升 v2)

## 待辦池(尚未排序)

- 階段 2: 卡片 CRUD + Slate 編輯
- 階段 3: 連結 + 盧曼編號
- 階段 4: 搜尋 + 差異化功能(產品靈魂)
- 階段 5: 拋光(匯出、E2E 測試等)

---

## 進度更新規則

- 每完成一個任務,把 `[ ]` 改成 `[x]`
- 進入新階段時,把「目前階段」改掉
- 卡關的事情寫在「卡關紀錄」(下方)

## 卡關紀錄

(暫無)
