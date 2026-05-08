# PROGRESS.md — Cardbox 開發進度

> 這個檔案記錄專案目前進度。Claude Code 在開始任務前應該讀這個檔案了解狀態。

## 目前階段

**階段 1 完成,待進入階段 2**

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

## 進行中

(無 — 等使用者下指令進入階段 2)

## 下一步(階段 2)

- [ ] cardStore 升級成完整資料模型(Card / CardPlacement 拆開)
- [ ] editingStore:全域唯一 editingCardId
- [ ] CardEditor:Slate 編輯器(只在 editingCardId === id 時掛)
- [ ] 雙擊空白 = 新增卡片;雙擊卡片 = 進入編輯
- [ ] markdown.ts:md ↔ Slate 轉換 + LRU 快取
- [ ] ime.ts:中日韓 IME 守衛
- [ ] Dexie schema:cards / placements / links + 防抖儲存
- [ ] **關卡:新增、編輯、儲存、重開 app 資料還在**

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
