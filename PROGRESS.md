# PROGRESS.md — Cardbox 開發進度

> 這個檔案記錄專案目前進度。Claude Code 在開始任務前應該讀這個檔案了解狀態。

## 目前階段

**階段 4 完成,Cardbox 進入「自用級可運作」狀態**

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

## 進行中

(無 — Cardbox 核心功能完成,進入階段 5「拋光」或實際使用養 bug)

## 下一步(階段 5 — 拋光,可選)

- [ ] 完整 markdown 解析(粗體 / 標題 / 清單 / 表格 / 數學公式)
- [ ] 純 markdown 檔匯出(File System Access API)
- [ ] PDF / PNG 匯出
- [ ] 連線端點對齊卡片邊緣(目前中心到中心)
- [ ] 卡片 Resize handles
- [ ] 卡片刪除 UI
- [ ] 多選 / 框選
- [ ] Playwright E2E 測試 IME 與 selection
- [ ] 程式碼分割(主 bundle 從 164kB 拆得更小)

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
