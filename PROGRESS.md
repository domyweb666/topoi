# PROGRESS.md — Cardbox 開發進度

> 這個檔案記錄專案目前進度。Claude Code 在開始任務前應該讀這個檔案了解狀態。

## 目前階段

**階段 0 完成,待進入階段 1**

## 已完成

- [x] 確認技術棧(見 DECISIONS.md)
- [x] 寫好 CLAUDE.md 規範文件
- [x] 寫好 PROGRESS.md(這個檔案)
- [x] 寫好 DECISIONS.md
- [x] Vite + React + TS 專案初始化
- [x] 安裝核心依賴(zustand, immer, rbush, slate, slate-react, slate-history, dexie, minisearch, @types/rbush)
- [x] 建立 src/ 目錄結構(按 CLAUDE.md 第 2.2 節),每個檔案 TODO 註解空殼
- [x] 跑得起來空白頁(全螢幕灰色背景,無 Vite logo)

## 進行中

(無 — 等使用者驗收後進入階段 1)

## 下一步(階段 1)

- [ ] 寫 InfiniteCanvas:平移 + 縮放手勢
- [ ] 寫 Viewport:座標轉換
- [ ] 寫 spatialIndex:rbush 包裝
- [ ] 生成 5000 張假卡片驗證效能
- [ ] **關卡:5000 張卡片時 60fps 才能進階段 2**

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
