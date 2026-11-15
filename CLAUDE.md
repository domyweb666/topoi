# CLAUDE.md — 藕記(Topoi)專案規範

> 這份文件是 Claude Code(以及任何 AI 助手)在這個專案工作時的**第一準則**。
> 開始任何任務前,先讀完整份文件。違反這裡的規範,優先級高於完成任務本身。

---

## 0. 專案是什麼

**藕記**(對外名稱;技術代號仍是 Topoi,更早叫 Cardbox,程式碼與資料夾名仍留有這兩個字樣)是一款卡片盒筆記軟體,目標是還原盧曼 (Niklas Luhmann) 卡片盒筆記法的本質精神,而不只是取其形。

- **不是** 又一個 Heptabase / Obsidian 複製品
- **是** 解決現有筆記軟體三大原罪的嘗試:沒有空間記憶、沒有偶然性、沒有跨領域抽象連結

### 改名只改看得到的地方

下面三樣刻意保留舊名,不要「順手改掉」(2026-10-29 決定,理由見 DECISIONS.md 同日條目):

- `src-tauri/tauri.conf.json` 的 `identifier`(`tw.domi.cardbox`):一改就換了資料與 WebView 的儲存位置
- 預設資料夾 `$HOME/Topoi`(`dataDirBases.ts` 的 `HOME_SUBDIR`):改了 app 會去找新資料夾、看到空的就 seed 歡迎卡,是 2026-09-04 事故的翻版
- `msix/identity.json` 的 `displayName`:必須等於 Partner Center 保留名稱,要先在 Store 後台改名才能動

### 核心產品決策(不可任意變更)

1. **單一無限白板**:整個 app 只有一張白板,所有卡片都在這上面,沒有「換白板」這個概念
2. **目標規模**:同一張白板能順暢容納 **5000-10000 張卡片**,平常編輯體驗等同 Heptabase
3. **LOD 只到 Canvas 2D 兩層**:DOM tier(近景、可編輯)+ Canvas 2D tier(遠景色塊),MIN_ZOOM 0.05 可鳥瞰(2026-05-09 推翻原「不做 LOD」決策,見 DECISIONS.md);仍然**不需要 WebGL**
4. **資料以純文字檔為最終真相**:即使這個 app 死了,使用者的卡片必須是可讀的 markdown 檔

### 為什麼 5000-10000 張這個目標可行

Heptabase 卡在 100-150 張的原因不是物理極限,**是「所有卡片都常駐 mount 富文本編輯器」的設計取捨**。我們的破解方式只有一招:

> **視口外的卡片不渲染富文本,只畫輕量靜態 HTML;只有「正在編輯」的單張卡片才掛 Slate。**

這一招是這個專案的技術核心。動到這一招的所有變更,都要先問人類。

---

## 1. 技術棧(已決定,不要任意更換)

| 層 | 選擇 | 為什麼 |
|---|---|---|
| 框架 | React 19 + TypeScript | 既定 |
| 建置 | Vite | 既定 |
| 測試 | Vitest (happy-dom) + Playwright (E2E) | 單元測試用 Vitest,IME / selection 用 Playwright |
| 無限畫布 | **自己寫**(~300 行) | tldraw 4.x 商用要 $6,000/年;Pixi.js 對我們的場景過度 |
| 富文本 | Slate 0.123 | 既定,但**只在編輯中的卡片啟用** |
| 狀態管理 | Zustand | 簡單、AI 不易寫錯、效能好(immer 裝過但從未用上,2026-07-05 移除) |
| 空間索引 | rbush (R-tree) | 5000+ 卡片時找視口內卡片必須 O(log n) |
| 持久化 | Tauri plugin-fs + 自寫 fsAdapter | 純 markdown 檔 + index.json 是最終真相;瀏覽器版只剩記憶體 fallback(2026-05-11 移除 Dexie) |
| 全文搜尋 | MiniSearch | 純前端、輕量、5K 卡片秒搜 |
| 語意搜尋(後期) | transformers.js | 本地 embedding,不送雲端,實現「跨領域抽象連結」 |

### 禁止事項

- ❌ 禁止引入 tldraw(授權成本問題)
- ❌ 禁止引入 Pixi.js / Three.js / WebGL(過度工程,我們的規模不需要)
- ❌ 禁止引入 Redux / MobX / Recoil(已選 Zustand)
- ❌ 禁止引入 styled-components / emotion(用原生 CSS 或 CSS Modules)
- ❌ 禁止引入 UI 元件庫(MUI / Antd / Chakra),這個產品的視覺要極簡且自製
- ❌ 禁止 embedding / 語意搜尋走雲端 API — 必須用 transformers.js 在本地跑
- ❌ 禁止「背景自動」把卡片資料送出。唯一例外是「問 AI」:使用者主動觸發時,依設定走本機 claude CLI 或 codex CLI(各吃使用者自己的訂閱額度),或使用者自己在設定頁填 API key 的 OpenAI 相容端點(2026-07-02 多米核准;2026-07-16 加 codex CLI,多米核准)

---

## 2. 架構鐵則

### 2.1 檔案大小

- **單檔上限 400 行**(含註解)
- 接近 350 行就要主動提出拆檔建議
- 如果你發現某個檔案已經超過 400 行,**先停下手邊的功能開發,提出拆檔計畫,等人類同意再繼續**

### 2.2 目錄結構(不要擅自改動)

```
src/
  store/                  # Zustand stores
    cardStore.ts          # 卡片資料 + CRUD
    cameraStore.ts        # 平移縮放狀態
    spatialIndex.ts       # rbush 空間索引包裝
    editingStore.ts       # 全域唯一的編輯中卡片 ID
  canvas/                 # 無限畫布核心(改動要先問)
    InfiniteCanvas.tsx    # 畫布容器
    Viewport.ts           # 座標轉換 + 視口計算
    useGestures.ts        # 滑鼠/觸控/滾輪手勢
  card/                   # 卡片相關元件
    CardView.tsx          # 靜態卡片視圖(視口內、未編輯)
    ime.ts                # IME 守衛邏輯(中日韓輸入法)
    editor/               # Slate 編輯模式(CardEditor.tsx 等,只給當前編輯卡片用)
    markdown/             # md ↔ Slate 轉換 + LRU 快取(parser / serializer / cache)
  link/                   # 卡片連結
    linkStore.ts          # 連結資料(獨立於卡片)
    LinkRenderer.tsx      # SVG 連線渲染
  section/                # 白板上的群組框
  tag/                    # 標籤(tag 庫、tag 操作)
  history/                # 全域 undo / redo
  library/                # 卡片庫面板
  import/                 # 匯入(編碼偵測、內容去重)
  ai/                     # 問 AI / AI 助理(claude CLI 或 OpenAI 相容端點)
  coach/                  # 聚光燈操作提示(用到才出現;資料在 coachHints.ts)
  mascot/                 # 吉祥物(戴蓮蓬頭套的火柴人;姿勢在 poses.ts,繪製在 render.ts)
  persistence/            # 資料持久化
    db.ts                 # adapter 分流(桌面 fsAdapter / 瀏覽器記憶體 fallback)
    fsAdapter.ts          # Tauri fs:純 markdown 檔 + index.json
    autosave.ts           # 防抖儲存
    export.ts             # 匯出(md / PNG / PDF)
  search/                 # 搜尋
    fulltext.ts           # MiniSearch 索引
    semantic.ts           # transformers.js 語意搜尋
  app/
    App.tsx
    main.tsx
```

### 2.3 資料模型(這是地基,動之前先問)

```typescript
// 卡片本體 — 跟空間位置完全分離
type Card = {
  id: string                    // ULID 或 nanoid
  md: string                    // markdown 原文(source of truth)
  luhmannId?: string            // 盧曼編號,如 "21/3d1"(可選)
  metadata: Record<string, any> // 預留擴充,新功能加在這裡
  createdAt: number
  updatedAt: number
}

// 卡片在白板上的位置 — 跟卡片本體解耦
// 設計成獨立 entity 是為了未來支援 mirror cards
type CardPlacement = {
  cardId: string
  x: number
  y: number
  width: number
  height: number
}

// 卡片之間的連結 — 雙向
type Link = {
  id: string
  fromId: string
  toId: string
  type: 'manual' | 'sequence' | 'semantic'
  createdAt: number
}
```

**為什麼卡片和位置要分開?**

- 未來支援 mirror cards(同一張卡片在多個位置出現)
- 未來支援「時間軸視圖」「列表視圖」等不同呈現方式
- 卡片本體可以匯出成純 markdown 檔,位置資訊單獨另存

**禁止把 markdown 直接塞在 placement 裡**,這是把空間和內容耦合,會限制未來擴展。

---

## 3. 效能鐵則

### 3.1 視口虛擬化

**任何時候,DOM 上同時存在的卡片元素數量 ≤ 視口內可見數量 + 緩衝區(例如視口外 200px)。**

實作方式:
1. `cameraStore` 提供當前視口邊界
2. `spatialIndex` (rbush) 用視口邊界 query 出可見卡片
3. 只渲染 query 結果

**禁止寫出 `cards.map(card => <CardView />)` 這種把全部卡片都掛上 DOM 的程式碼。**

### 3.2 編輯器只能有一個

全域只有**一張**卡片掛 Slate 編輯器,由 `editingStore.editingCardId` 決定。

- 點擊空白處 / 按 Esc → `editingCardId = null`,Slate 卸載
- 雙擊另一張卡片 → 先觸發前一張的儲存,再切換 `editingCardId`

**禁止為了「方便」把每張卡片都做成 always-editable**。這是 Heptabase 卡 100 張的根本原因。

### 3.3 平移縮放必須 60fps

階段 1 結束時要錄一段 Chrome DevTools Performance,5000 張假卡片時 frame time < 16ms。

達不到就停下來,不要往階段 2 走。

---

## 4. 開發階段(嚴格按順序)

不要跳階段。每個階段結束時,功能都要能 demo、能用。

### 階段 0:環境 + 骨架(2-3 天)
- Vite + React + TS 初始化
- 安裝依賴
- 建立目錄結構
- 跑得起來空白頁

### 階段 1:無限畫布 + 5000 張假卡片證明效能(3-5 天)
- 平移、縮放手勢
- 假資料 5000 張卡片
- rbush 空間索引
- **驗收:5000 張卡片時 60fps**

### 階段 2:卡片 CRUD + Slate 編輯(5-7 天)
- 雙擊新增卡片
- 雙擊進入編輯模式(只有當前卡片掛 Slate)
- markdown ↔ Slate 轉換 + LRU 快取
- IME 守衛
- 防抖儲存(storage adapter)

### 階段 3:連結 + 盧曼編號(3-5 天)
- 拖線建立連結
- SVG 連線渲染
- 盧曼編號自動生成(可選功能)

### 階段 4:搜尋 + 差異化功能(7-10 天)— **這才是產品的靈魂**
- MiniSearch 全文搜尋
- 「附近卡片」面板
- transformers.js 語意搜尋
- 「語意鄰居」推薦
- 時光機(隨機冒出 30 天沒看過的舊卡)

### 階段 5:拋光(持續)
- 表格、數學公式、footnotes
- PDF/PNG 匯出
- 純 markdown 檔匯出(File System Access API)
- Playwright E2E 測試 IME 和 selection

---

## 5. AI 工作守則(給 Claude Code 看)

### 5.1 開始任何任務前

1. **讀完這份 CLAUDE.md**
2. **讀 PROGRESS.md** 了解現在在哪個階段
3. **讀 DECISIONS.md** 了解過去做過哪些設計決策
4. 如果任務跟階段不符,先問人類

### 5.2 動以下檔案前必須先問

- `src/canvas/` 任何檔案(無限畫布是地基)
- `src/store/cardStore.ts`(資料模型)
- `src/card/ime.ts`(IME 守衛邏輯,踩過坑的)
- `src/card/markdown.ts`(轉換邏輯,有 LRU 快取)

### 5.3 寫程式時的具體規範

- **禁止 `any`**。如果真的不知道型別,用 `unknown` 然後 narrow
- **禁止 `// @ts-ignore`**。改用 `// @ts-expect-error` 並寫原因
- **註解寫「為什麼」不是「在做什麼」**。程式碼自己會說在做什麼
- **新增檔案前**先看現有目錄結構,放在對的位置
- **重構別人的程式碼前**,先問人類

### 5.4 IME 守衛(這段邏輯不要動)

中日韓輸入法在組字過程中會觸發大量 `input` 事件,如果直接處理會造成:
- 已經組到一半的字被「儲存」進資料
- 游標位置錯亂
- 重複觸發 markdown 轉換

正確處理:用 `compositionstart` / `compositionend` 包住,組字期間不觸發儲存和轉換。

**如果你看到這段邏輯,不要「優化」它。它長得醜是因為它在處理瀏覽器跨平台跨輸入法的眾多 edge case。**

### 5.5 效能優化的時機

- **階段 1-3 完成前,不要做任何「為了效能」的優化**(rbush 虛擬化除外,那是必需的)
- 優化前先 profile,不要靠直覺
- 不要為了「未來可能的效能問題」加抽象層

### 5.6 提交訊息格式

```
<scope>: <做了什麼>

為什麼這樣做(如果不是顯而易見的)
```

例如:
```
canvas: 加上滾輪縮放,以游標位置為錨點

之前的實作是以畫布中心為錨點,使用者體驗不直覺。
改成以游標位置為錨點後,符合 Figma / Heptabase 的慣例。
```

### 5.7 卡關時的求助順序

1. 重讀 CLAUDE.md 看有沒有相關規範
2. 看 DECISIONS.md 看以前怎麼處理類似問題
3. 看 git log 看最近的相關 commit
4. **不要自己亂改架構解決問題,問人類**

---

## 6. 產品哲學(讀懂這段才能寫對程式)

這個產品想解決的是現有筆記軟體的三大原罪:

### 原罪 1:沒有空間記憶
紙本卡片有實體位置,你的手記得「那張在右下角第三排」。數位筆記沒有這層記憶,卡片藏在資料夾裡,搜不到 = 不存在。

**我們的解方**:單一無限白板上的固定空間位置 + minimap + 「這附近還有什麼卡片」面板。

### 原罪 2:沒有偶然性
盧曼翻找卡片時會「順帶看到」其他卡片,觸發意外連結。Obsidian 的搜尋是 1:1 對應,不會有偶遇。

**我們的解方**:時光機(隨機冒出舊卡)、附近卡片面板、語意鄰居推薦。

### 原罪 3:沒有跨領域抽象連結
搜尋只能找關鍵字一樣的東西。但「第一性原理」和「成本最底層是什麼」概念相同、用詞不同,搜不到。

**我們的解方**:transformers.js 本地 embedding + 向量搜尋。**這是現代 AI 給予盧曼方法的最大加成,一定要做好。**

### 一個提醒
做技術決策時,如果在「兩個方案都行」之間猶豫,選**更貼近這三個原罪解方**的那個。技術只是手段,解這三件事才是目的。

---

## 7. 我(人類)是誰

我是多米,內容創作者,長期實踐卡片盒筆記法。我自己會寫程式但主要靠 Claude Code 輔助,所以這份 CLAUDE.md 寫得比一般專案詳細,目的是讓 AI 不要亂跑。

**我的偏好**:
- 簡潔 > 抽象
- 可讀 > 巧妙
- 能跑 > 完美
- 可拋棄的程式碼 > 過度工程

**我會在這些時候介入**:
- 階段切換前(必須我同意才能進下一階段)
- 動到第 5.2 節列出的檔案前
- 任何架構級的變更
- 引入新的 npm 套件前

---

## 8. 變更紀錄

這份 CLAUDE.md 本身的變更要記錄在這裡:

- 2026-05-08: 初版建立(多米 + Claude)
- 2026-07-02: 雲端 API 禁令改寫 — embedding 仍強制本地;「問 AI」開放使用者自填 API key 串 OpenAI 相容端點(多米核准,對應設定頁功能)
- 2026-07-11: 事實對齊(audit M29),不動任何規範 — 專案名 Cardbox→Topoi;核心決策 #3 改述為「LOD 只到 Canvas 2D 兩層,仍禁 WebGL」(對齊 DECISIONS.md 2026-05-09);技術棧持久化列 Dexie→Tauri plugin-fs + fsAdapter;§2.2 目錄結構補齊 ai/ history/ import/ library/ section/ tag/ 與 card 的 editor/ markdown/ 子目錄;階段 2 清單「Dexie 防抖儲存」改「防抖儲存(storage adapter)」
- 2026-07-16: 「問 AI」例外條款加 codex CLI 第三供應商(多米核准,借鑑 llm-gateway 模組,見 DECISIONS.md 同日條目)
- 2026-10-29: 改名「藕記」(多米核准,見 DECISIONS.md 同日條目)— 標題與 §0 專案名 Topoi→藕記,Topoi 降為技術代號;§0 新增「四樣刻意保留舊名」清單(tauri identifier、productName、預設資料夾 $HOME/Topoi、msix displayName),避免 AI 把它們當成漏改的地方順手統一掉。外觀同日改蘋果風、主色品牌綠 #1f8a5b→藕荷 #8b5a71,但那是 theme-apple*.css 疊加,沒有動本文件任何規範
- 2026-11-03: `productName` 由 Topoi 改為「藕記」(多米核准,0.2.1 起,見 DECISIONS.md 同日條目)— §0 保留舊名清單從四樣減為三樣。捷徑、開始功能表、應用程式清單、Mac 的 app 名稱跟著變;執行檔仍是 cargo 名 `topoi.exe`,上傳檔名用拼音 `Ouji_`
- 2026-11-15: §2.2 目錄結構補 coach/(聚光燈操作提示,多米核准新增資料夾,見 DECISIONS.md 同日條目)
- 2026-11-15: §2.2 目錄結構補 mascot/(吉祥物與角色動畫,多米核准新增資料夾,見 DECISIONS.md 同日條目)
