# DECISIONS.md — Cardbox 設計決策紀錄

> 這個檔案記錄重要的架構/技術/產品決策,以及**為什麼**這樣決定。
> 想推翻某個決策前,先讀懂當初為什麼這樣選。

---

## 2026-05-08 — 不用 tldraw,自己寫無限畫布

**選項評估**:
- A. tldraw 4.5:功能完整,但商用授權 $6,000/年
- B. Pixi.js:免費商用,但對「卡片」這種 DOM-friendly 場景過度
- C. 自己寫:~300 行核心邏輯,完全自由

**選擇:C**

**理由**:
- 我們只需要「卡片」一種物件,不需要 tldraw 80% 的通用形狀功能
- 平移 + 縮放 + 座標轉換是已知簡單問題
- 避免 $6K/年授權成本
- AI 寫起來比 tldraw 自訂 shape 系統簡單(學習成本低)

**代價**:
- 沒有 tldraw 內建的 multi-touch、選取框、複製貼上等小功能,要自己補
- 沒有 tldraw 社群的 bug 修復

---

## 2026-05-08 — 不做 WebGL / LOD 三層渲染

**背景**:原本考慮過「DOM (近) + Canvas 2D (中) + WebGL (遠)」三層渲染,支援 10 萬+ 卡片鳥瞰。

**選擇**:不做。只做「視口內 DOM」+「視口外不渲染」兩層。

**理由**:
- 使用情境確認:鳥瞰星雲不重要,平常都在編輯區域工作
- 目標規模 5000-10000 張,DOM 虛擬化 + rbush 空間索引綽綽有餘
- WebGL 增加 AI 寫程式的出錯機率,得不償失

**未來如果規模超過 10000 張**:再回頭考慮加 Canvas 2D 中景渲染。WebGL 大概率永遠不需要。

**2026-05-09 推翻**:見下一條。

---

## 2026-05-09 — 加 Canvas 2D 中景渲染,MIN_ZOOM 0.3 → 0.05

**背景**:當初為了避免 DOM 在低 zoom 渲染上千張卡片,把 MIN_ZOOM 鎖在 0.3
(同時刻見大概 322 張)。實作後使用者覺得這個限制讓「無限白板」缺了
真正鳥瞰看全貌的能力。

**選擇**:加 LOD scope B(DOM + Canvas 2D 兩 tier),MIN_ZOOM 拉到 0.05。

**實作**:
- 視口內卡片依 `placement.width × cam.zoom`(螢幕寬度 px)分流:
  · ≥ 60px → DOM `<CardView/>`(可編輯、可拖、有 link handle)
  · < 60px → Canvas 2D `fillRect` + `strokeRect`(唯讀)
- 新元件 `canvas/CanvasLayer.tsx` 在 world transform 之外,直接畫 screen-space
- LinkRenderer 仍 SVG,跨 tier 連線正常
- WebGL 維持不做

**理由**:
- 解放 MIN_ZOOM,真正具備鳥瞰能力(原罪 1「沒有空間記憶」的解方需要這個)
- Canvas 2D 5000 fillRect 約 3ms,實測比 React 重 reconcile 5000 個 fiber 快 10x+
- 比 WebGL 簡單,AI 寫不出大問題

**代價**:
- 多一個渲染路徑要維護
- Canvas tier 卡片不可互動,要先放大才能編輯
- 跨 60px 閾值切換時可能有微小視覺跳動(看實測)

**何時推翻**:卡片數突破 50000 還順 → 不需要再加 WebGL;若有效能瓶頸到視口
內 5000 張仍卡,再考慮分塊 Canvas 或 OffscreenCanvas worker。

---

## 2026-05-08 — Slate 只在編輯中的卡片啟用

**背景**:Heptabase 的 100-150 張卡片上限,根本原因是「所有卡片都常駐 mount 富文本編輯器」。

**選擇**:全域只有一張卡片掛 Slate,其他卡片用純 HTML 顯示 markdown 渲染結果。

**實作**:
- `editingStore.editingCardId: string | null` 全域唯一
- `CardView` 雙模式渲染:editing → `<CardEditor>`,otherwise → `<StaticCardView>`
- 切換時觸發前一張的儲存

**代價**:
- 切換編輯時有極短延遲(Slate mount 成本),但體感應該沒差
- 多選編輯不行(but 卡片盒筆記法本來就一次寫一張)

---

## 2026-05-08 — 卡片本體和空間位置分離

**選擇**:
```typescript
type Card = { id, md, luhmannId?, metadata, createdAt, updatedAt }
type CardPlacement = { cardId, x, y, width, height }
```

而不是把 x/y 直接塞在 Card 裡。

**理由**:
- 未來支援 mirror cards(同一張卡片在多個位置)
- 卡片本體可以獨立匯出成純 markdown 檔
- 未來支援列表視圖、時間軸視圖等不同呈現方式

---

## 2026-05-08 — Markdown 是 source of truth,不是 Slate JSON

**選擇**:卡片儲存 `md: string`,Slate 在編輯時轉成 Slate node,儲存時轉回 markdown。

**理由**:
- 純 markdown 檔可以匯出,即使這個 app 死了使用者資料也能用
- 對齊「資料以純文字檔為最終真相」的產品哲學
- Obsidian / Heptabase 也是這個方向

**代價**:
- markdown ↔ Slate 不是無損,複雜結構可能掉資訊
- 每次編輯都要 round-trip 轉換 → **用 LRU 快取緩解**(`src/card/markdown.ts`)
- 表格、數學公式、footnote 在 markdown 字串裡會變複雜 → **要寫測試覆蓋 round-trip**

**何時推翻這決策**:如果發現複雜結構掉資訊的 case 越來越多,改成 Slate JSON 為主、匯出時才轉 markdown。

---

## 2026-05-08 — Embedding 在本地跑,不送雲端

**選擇**:用 transformers.js 在瀏覽器跑 embedding 模型,不呼叫 OpenAI API。

**理由**:
- 卡片內容是使用者最私密的思考,不能送雲端
- 對齊「資料以純文字檔為最終真相」「使用者擁有資料」的哲學
- 沒有 API 費用,可以無限次重新 embedding

**代價**:
- 第一次載入模型大約 30-100MB,要做好 loading UX
- embedding 速度慢於雲端 API,但卡片寫完慢慢算就好,不需要即時

---

## 2026-06-24 — Windows Tauri fs scope 用 `**`,放棄 `$APPDATA` 變數

**背景**:`npm run tauri:dev` 在 Windows 桌面視窗卡「載入中」。console 報
`forbidden path: ...\tw.domi.cardbox\cardbox\index.json ... not allowed on the scope for allow-exists`。
init 第一步 `loadEmbeddingCache → fsAdapter.exists()` 被 Tauri 權限擋掉就 throw,整個 init 卡死。
程式碼自 5/11 沒動過,推測是這段期間 Windows / WebView2 / Tauri 元件自動更新改了路徑 canonicalize 行為。

**選項評估**:
- A. 調 `fs:scope` 的 `$APPDATA` 變數寫法(`$APPDATA`、`$APPDATA/**`、`$APPDATA\**`)
     → 實測搭配全正斜線、全反斜線路徑**全部仍 forbidden**
- B. scope 放成 `**`(放行任意路徑)→ 立刻通過
- C. 改寫成自訂 Rust invoke command 繞過 scope(最安全,但要動 src-tauri Rust)

**選擇:B(暫定)**

**理由**:
- 根因是 Tauri/plugin-fs 在 Windows 把路徑 canonicalize(很可能帶 `\\?\` 延伸長度前綴),
  而 `$APPDATA` 展開出來的 pattern 沒那個前綴,**永遠對不上**。這是框架層 bug,不是設定寫錯。
- `**`(require_literal_separator=false)能吃掉任何前綴,是目前唯一能過的寫法。
- 搭配 `fsAdapter.ts` 改用 `appDataDir()` 取絕對路徑(原生分隔符),不再用 `BaseDirectory.AppData` + 相對路徑。
- 純編碼函式拆到 `cardFileCodec.ts`(讓 fsAdapter 守住 400 行)。

**代價**:
- `**` 等於給 webview fs 讀寫任意路徑,對本地筆記 app 偏寬。

**何時推翻這決策**:想收窄安全範圍時,改走 C(自訂 Rust command),或試 `**/tw.domi.cardbox/**`
這種前綴 `**` 吸前綴的 pattern,或升級 Tauri/plugin-fs 到修好 canonicalize 的版本。收窄前都要重測。

**→ 已推翻(2026-06-28 前後,2026-07-03 補記)**:scope 已收窄成 `**/cardbox` + `**/cardbox/**`
(正反斜線各一組,前綴 `**` 吸掉 `\\?\` canonicalize 前綴,實測可過)。cardbox 外的任意路徑
(備份 zip 的 save/open)走 lib.rs 自訂 command `read_external_file` / `write_external_file`
小門 —— 即當初的方案 C + pattern 收窄兩招並用。桌面版已在此組態下實跑驗證
(PROGRESS 2026-07-02 桌面實測)。安全顧慮解除,`**` 不再存在。

**→ 小門已被取代(2026-07-11)**:`read_external_file` / `write_external_file` 本身仍是
「webview 可讀寫任意路徑」的攻擊面,audit H11 後整段搬進 Rust 端,見 2026-07-11 條目。

---

## 2026-06-24 — 換電腦資料不變:雲端資料夾 + 備份檔 兩條路都做

**背景**:多米要「換電腦用時再匯入,檔案不變」,或「把資料夾設成 Google Drive 那種雲端式」。
既有的「📥 .md」匯出只匯卡片內文,不含 index.json(位置/連結/section/embedding),
換電腦後白板佈局會掉,不符「檔案不變」。

**選項評估**:
- A. 可設定資料夾位置 → 指到雲端同步資料夾,持續自動同步
- B. 整包備份 / 還原成單一 .zip → 手動、離線、零衝突
- C. 只做其一

**選擇:A + B 都做**(多米拍板)

**實作**:
- A:`fsAdapter.abs()` 改成讀 `localStorage['cardbox.dataDir']` 覆寫 base(沒設用 `$APPDATA`)。
  用 localStorage 存路徑是為了避開「設定本身要存哪」的雞生蛋問題(它不能存在會被搬走的資料夾裡)。
  `dataLocation.ts` 處理選資料夾 / 搬移 / 重設:新位置沒資料就把目前的 cards + index.json 複製過去,
  已有資料就直接讀;切換後 `location.reload()` 重新 hydrate(等同 restart,免裝 plugin-process)。
  snapshots/ 不搬 — 是 LOD 快取,新位置會自動重生。
- B:`backup.ts` 直接讀寫真實檔(格式跟 fsAdapter 一致)打包 .zip;還原時 `clearAll()` 再寫回 + reload。
- 兩者都需要 Tauri `dialog` 權限 → capabilities 加 `dialog:default/allow-save/allow-open`。

**代價**:
- 雲端同步:同一時間兩台機器都編輯會撞 index.json,UI 已提示「同一時間只在一台編輯」。
- localStorage 存資料夾路徑:若使用者清掉瀏覽器資料(Tauri webview 一般不會)會回退預設位置;資料還在,重設指回即可。

**何時推翻**:若要自動偵測 / 解雲端衝突,得做 per-card 檔案層級的 merge(現在是整包 index.json 覆寫)。

---

## 2026-06-24 — 多選卡片依連結結構合併匯出成單一檔

**背景**:多米把一本書拆成卡片寫完筆記後,要一次匯出貼進 Word 繼續編輯,
不想一張一張複製貼上,且順序要照連結結構(章節順序)。

**選擇**:`combinedExport.ts`,只看「兩端都在選取集合內」的連結當有向邊,
in-degree 0 的卡當起點,順連結方向前序 DFS;分支 / 起點 / 孤立卡用畫布位置 y→x 排序;
有環或走訪不到的卡按位置補後面。每張卡第一行抽出當標題(md 用 `#`,txt 用純文字行),
正文不重複該行。格式每次問(.md / .txt)。按鈕在多選浮動工具列「更多」popover。
排序 / 組檔邏輯有單元測試 `combinedExport.test.ts`(7 案全綠)。

---

## 2026-06-28 — 資料安全網:更新 app 不毀既有卡片 + 版本號

**背景**:多米要 (1) app 有版本號,知道迭代到第幾版;(2) **最重要** —— 更新後既有卡片
不能消失 / 不能毀損 / 連結結構不能掉。

**先釐清的事實**:卡片資料不在 app 裡,在 `$APPDATA/tw.domi.cardbox/cardbox/`(或自訂資料夾)。
每張卡是獨立 `.md`,位置/連結/section/embedding 在 `index.json`。更新 app 只換 `.exe`,
資料夾不會被碰 —— 所以「正常更新」本來就不會毀資料。真正的風險是下面三條。

**風險與對策**:
- **identifier 被改** → `appDataDir()` 指向新空資料夾,舊資料看似消失(其實還在原地)。
  **鐵則:`tw.domi.cardbox` 永不更動**。改了等於拋棄所有使用者資料。
- **index.json 解析失敗時舊碼會「當空檔」** → 接著 autosave 用空資料覆蓋 → 位置/連結真的沒了。
  這是最危險的一條,正中多米怕的「連結不見、結構喪失」。
- **改資料格式時無版本標記** → 新版讀不出舊格式 / 讀錯。

**選擇:A+B+C+D 全做**(多米拍板)

**實作**:
- A. `index.json` 加 `schemaVersion`(現為 1)+ `appVersion`。舊檔缺欄位 → 視為 v1、版本未知,
  不誤觸發備份。日後改格式把 `CURRENT_SCHEMA_VERSION` +1,在 `runUpgradeCheck` 寫 migration。
- B. `fsAdapter.loadIndex` 解析失敗時改走 `dataSafety.backupCorruptIndex()`:把壞檔改名成
  `index.json.corrupt-<時間戳>`(不刪、不覆蓋),再以空 index 繼續(卡片內文仍安全),並 toast 警告。
- C. `fsAdapter.loadAll` → `runUpgradeCheck`:比對上次寫入的 `appVersion` 與當前 `getVersion()`,
  版本前進或 schema 落後時,先 `dataSafety.backupData()` 整包複製 `cards/*.md` + `index.json` 到
  `cardbox/backups/<舊版>-<時間戳>/`(不備份 snapshots/,那是可重生快取),只留最近 5 份。
- D. 本決策 + identifier 鐵則(見上)。
- 版本號:`package.json` 對齊成 `0.1.0`;右下角 `VersionBadge` 用 `getVersion()` 顯示(minimap 正上方)。
- capabilities 加 `fs:allow-copy-file`、`fs:allow-rename`(備份要用)。

**代價**:
- 雲端資料夾(Google Drive)時 backups/ 也會被同步,佔額外空間 → 用「只留 5 份」上限壓住。
- 首次採用本機制時 `appVersion` 還是空的 → 不備份只戳版本(避免升級當下人人被迫備份);
  從下一次版本變動起才有自動備份保護。

**何時推翻**:若要更強保護(如每次啟動都備份、或 per-card 檔案層級的雲端 merge),再加。

---

## 2026-06-28 — Git 同步推 cardbox/,用 .gitignore 擋 snapshots/ 與 backups/

**背景**:使用者要「app 內一鍵 commit + push 到 GitHub」,當設定開關。資料本來就是
`<資料夾>/cardbox` 底下的純 .md + index.json,天生可版本控管。但 `cardbox/` 裡還混了
`snapshots/`(LOD 縮圖快取)、`backups/`(本機自動備份)、`index.json.corrupt-*`(壞檔備份),
全推上 GitHub 會讓 repo 灌一堆二進位 / 重複資料、diff 變髒。

**選項評估**:
- A. 系統 git CLI(plugin-shell 已是依賴,capabilities 已放行執行)→ push 認證沿用本機 git 設定。
- B. isomorphic-git → 要裝新套件,HTTPS push 認證還得自己處理。
- repo 根目錄:選 `cardbox/` 本身(不是它的上層),GitHub repo 根就直接是 `cards/` + `index.json`。

**選擇:A,repo 根 = `cardbox/`,推送前自動寫 `.gitignore`**

**理由**:
- 連線(links)存在 `index.json`(不是卡片檔),`index.json` 會被推 → 連線、位置、section、向量
  全跟著進 GitHub,換機 clone 原樣回來。
- `.gitignore` 由 `gitSync.ensureGitignore()` 在 commitAndPush 前確保存在(已存在不覆蓋),
  內容擋 `snapshots/`、`backups/`、`index.json.corrupt-*`。使用者零手動設定。
- 不裝新套件;認證走本機 credential helper / SSH,app 不碰密碼。
- `.gitignore` 路徑用 `cardboxPath(`${ROOT}/.gitignore`)` 組,避免 Windows 混合分隔符
  (見 memory/project_tauri_win_fsscope)。

**實作**:
- `src/persistence/gitSync.ts`:`isGitSyncEnabled`/`setGitSyncEnabled`(localStorage 開關)、
  `gitRepoState`(no-git / not-repo / no-remote / ready)、`commitAndPush`(add → commit → push,
  nothing-to-commit 不算錯)。
- `DataMenu.tsx`:「Git / GitHub 同步」區塊,開關勾了才出現「提交並推送」鈕,並顯示 repo 狀態提示。
- `capabilities/default.json`:`shell:allow-execute` 加 `git`。

**代價**:
- 「git init / 設 remote / 認證」是 app 外一次性設定(跟雲端資料夾一樣),app 只做之後的提交推送。
- 目前是手動按鈕,不自動 commit(避免每次 autosave 洗一堆 commit)。

**何時推翻**:若要「自動 commit(防抖 + 定時)」或 app 內代設 remote/認證,再加。

**→ 已移除(2026-07-11 補記)**:UI 區塊在 2026-07-05 `b4b30bb` 拿掉(雲端資料夾 + 備份 zip
已足夠),`gitSync.ts` 從頭到尾沒被任何檔案 import(audit M12),2026-07-11 連模組與
capabilities 的 `shell:allow-execute` git 放行一併刪除。要復活從 git 歷史撈。

---

## 2026-07-02 — 編輯手感三連改:單擊進編輯 + 游標落點 + 互動時暫停快照佇列

**背景**:多米要求編輯手感貼近 Heptabase。診斷出三個差距:(1) 雙擊進編輯後游標
一律跳文末,不是點到的字;(2) Slate chunk lazy load 首次進編輯有延遲,Suspense
fallback 還閃 raw markdown;(3) CDP profile 抓到打字期間 modern-screenshot(LOD
快照)在背景 drain 佇列,單張快照同步咬住主執行緒 100~700ms(10k 卡實測
max frame 749.7ms)。

**選項評估**(快照部分):
- A. 編輯 + 拖曳時暫停 snapshotScheduler pump,結束再 drain。
- B. 只暫停編輯中,拖曳留給「拖曳暫態層」一起做。
- C. 不動 canvas/,在 useCardSnapshot 端攔(任務執行前檢查、重排)。

**選擇:單擊直接進編輯(反轉 8802dce 的「單擊選取」)+ enterPoint 游標落點 +
閒置預載 Slate chunk + fallback 用 MarkdownView + 快照方案 A**(多米核准動 canvas/)

**理由**:
- 「點哪個字就從哪個字開始改」是 Heptabase 順滑感的核心;enterPoint 走
  editingStore consume-once,caretRangeFromPoint → toSlateRange,落點失敗
  fallback 文末。預覽/編輯 WYSIWYG 對齊(8802dce)保證同座標是同一個字。
- 單擊選取的既有用途不受傷:Ctrl+點、框選、toolbar 把手點擊、collapsed 卡
  仍是選取語意,Delete 刪卡路徑保留。
- 快照暫停用 boolean 閘門(setSnapEditBusy / setSnapDragBusy)而非計數器,
  呼叫端 idempotent,不怕 unmount 漏配對永久卡死。
- 成效:打字 p95 48.0ms → 22.5ms,max 749.7ms → 25.9ms(10k 卡)。

**代價**:
- 想「只選取一張卡」要 Ctrl+點或框選,比以前多一個修飾鍵。
- 編輯/拖曳期間快照佇列積壓,結束後才補拍(醒目度低,可接受)。

**何時推翻**:單擊進編輯若造成誤觸(例如常常只是想選卡),退回雙擊語意時
記得把 enterPoint 傳遞搬去 onDoubleClick。

---

## 2026-07-02 — Ctrl+G 重接到 useCanvasKeyboard;A2 block 拖曳與卡面 tag chip 確認已死

**背景**:HANDOFF 舊債。Ctrl+G 建 Section 的 handler 困在已不掛載的 Toolbar.tsx
(死碼),快捷鍵失效(batch-c 兩紅)。另查明 batch-a 紅燈根因:block 拖曳重排
(chunk A2)與卡面 tag chip(chunk A4)兩個功能在 6e48af0 之後的重構已從產品消失,
不是斷言過時。

**選擇**:createSectionFromSelectionOrCenter 搬到 `src/section/createSection.ts`,
快捷鍵接進 useCanvasKeyboard(多米核准);A2 / A4 測試標 test.skip 留註記,
要不要重做功能等多米決定。

**理由**:useCanvasKeyboard 常駐掛載,是全域快捷鍵的正確落點;函式搬到 section/
讓右鍵選單與快捷鍵共用,不再依賴死碼檔。

**代價**:Toolbar.tsx 仍是死碼檔(只剩匯出/AI 按鈕 UI),清理留待日後。

---

## 2026-07-03 — vite build 靜默失敗根因是 Rolldown worker 子建置,升 8.1.3 解決,拆掉繞路 build script

**背景**:`npm run build` 長期壞掉。5/11 記錄為「Vite 8 CLI 在 Windows Node 24 worker thread 啟動 rolldown 時 silent crash」,workaround 是 node -e inline 呼叫 build API;7/2 記錄為「中文路徑既有問題 exit=127」。實測發現更糟:inline workaround 也只是**假綠**——transform 完就靜默結束(exit 0),dist/ 根本沒寫出 chunk。

**排查**(逐一排除):
- 最小專案 + vite 8.0.12 + 純 ASCII 路徑 → 過
- 同一最小專案搬進中文路徑 → 過(**「中文路徑」假設不成立,PROGRESS 舊記錄是誤判**)
- 中文路徑 + Web Worker → 過;+ @vitejs/plugin-react → 過
- 真專案把 `semantic.ts` 的 `new Worker(new URL('./embedWorker.ts', ...))` 斷掉 → **整包 434 modules 立刻過**

根因:**embedWorker 的 worker 子建置(內含 @huggingface/transformers)讓 rolldown 1.0.0 原生層靜默 crash**,且 crash 後 process 以 exit 0 收場。

**選擇**:升級 vite 8.0.12 → 8.1.3(rolldown 已修),恢復正規 `tsc -b && vite build`,刪掉 node -e 繞路 script、`scripts/build.{cjs,mjs}`、`vite-build.sh`,`beforeBuildCommand` 恢復 `npm run build`。

**附帶發現**:殘留的 `vite.config.js`(5/11 workaround 產物)因為 vite 找 config 是 .js 優先,一直**遮蔽** `vite.config.ts` —— 已刪,現在 `.ts` 是唯一 config。驗證過 embedWorker chunk(1.25MB IIFE)有把 transformers 完整打包、無裸 import,主 build 的 `external` 沒有漏進 worker 子建置。

**代價**:無。build 513ms、18 assets、smoke e2e 12 綠。

**何時推翻**:無需推翻;若未來 vite 升版又出現「exit 0 但 dist 沒東西」,先檢查 worker 子建置,不要再懷疑中文路徑。

**→ 部分修正(2026-07-03 同日,晚間)**:「中文路徑假設不成立」下早了。8.1.3 修好的是 worker 子建置 crash 沒錯,但還藏著第二顆雷,見下一條。

---

## 2026-07-03 — dist 非空時 vite build 必炸,根因是 Node 24 recursive rm 在中文路徑無聲 crash,build 前改用逐檔清空

**背景**:e2e webServer 改回 `npm run build && vite preview`(還原本來的設計意圖)後,第一輪 39 綠,第二輪起 webServer 直接起不來(exit 0xC0000409)。直跑 `npm run build` 有時過有時 exit 127,規律抓了很久。

**排查**(逐一收斂):
- 懷疑 Playwright spawn 環境(FORCE_COLOR / cmd.exe / pipe stdout)→ 全部單獨重現不了
- 對照所有成功/失敗案例,共通點浮出:**成功的都是 dist 不存在或為空,失敗的都是 dist 有東西**
- dist 滿 + 預設 emptyOutDir → 3/3 炸;dist 空目錄 → 過;`--emptyOutDir false` → 過
- 再往下挖:`node -e "fs.rmSync(dir,{recursive:true})"` 在**任何含中文的路徑**上直接無聲 crash(exit 127、零輸出、目錄沒刪),連全新測試目錄都炸;C 槽英文路徑過、E 槽英文路徑過、cwd 在哪無關 —— 純粹是**目標路徑含非 ASCII 字元**觸發
- 逐檔 `unlinkSync` + 空目錄 `rmdirSync` 在中文路徑下都正常

**根因**:Node 24.13 的 recursive `fs.rm` 在非 ASCII 路徑上無聲 crash。vite build 的 emptyOutDir 走同一條路,所以 dist 非空的第二次 build 必炸。7/3 上一條的驗證(build 513ms 綠)是乾淨 dist 下的假象;5/11 最初的「中文路徑」診斷方向其實對了一半。

**選擇**:新增 `scripts/clean-dist.mjs`(手動遞迴 walk:逐檔 unlink + rmdir),`npm run build` 在 vite build 前先跑它,讓 emptyOutDir 面對空目錄。不加新套件、不動 vite config。

**驗證**:dist 滿的狀態下連續 3 次 build 全過;全套 e2e(prod build + vite preview)連兩輪 39 過 / 1 skip。

**代價**:build 多一步 clean(毫秒級)。

**何時推翻**:Node 修好 recursive rm 的非 ASCII 路徑 crash 後(升 Node 時拿掉 clean-dist 試一次 dist 滿的連續 build 就知道),可以刪 script 恢復純 `tsc -b && vite build`。

---

## 2026-07-11 — 匯出/備份對話框搬進 Rust 端,關掉 webview 任意路徑小門(audit H11)

**背景**:2026-06-24 fs scope 收窄後,cardbox 外的讀寫(備份 zip、匯出檔)靠 lib.rs 的
`read_external_file` / `write_external_file` 自訂 command 放行。審查指出這等於留了一扇
「webview 傳什麼路徑就讀寫什麼」的門,scope 收窄被小門抵銷;一旦 webview 被注入
(http 放行 `https://**` 是已知外洩面),任意路徑讀寫直接可用。

**選項評估**:
- A. 小門加路徑驗證(擋 ../、限副檔名)→ 治標,路徑仍由 webview 決定
- B. 對話框 + 讀寫整段搬進 Rust 端:webview 只說「我要存備份」,Rust 自己彈 dialog、
  自己拿路徑、自己寫檔,路徑永不經過 webview

**選擇:B**(commit `853ea47`,dialogs.rs 三個 command)

**理由**:
- 路徑不經 webview,注入場景下攻擊者拿不到任意路徑讀寫
- 順手把 bytes 過 IPC 從 JSON number array 改 base64(~4x 膨脹與 stringify 卡頓一併解)
- capabilities 同步刪 `dialog:allow-save` 與 claude/claude.cmd 死條目

**代價**:
- 存檔對話框的檔名建議、副檔名過濾邏輯搬到 Rust,前端測不到,要靠桌面實跑驗

**何時推翻這決策**:不推翻;若日後要加新的「存到任意位置」功能,一律走 dialogs.rs 同款
Rust 端模式,不要再開 webview 傳路徑的 command。

---

## 2026-07-11 — embeddings 拆出 index.json 成獨立檔,schema v1→v2(audit H10)

**背景**:語意搜尋的 embedding 向量(每卡 384 維 float)原本序列化塞在 index.json。
卡片多了以後 index.json 背著 ~10MB 向量資料,每次 autosave 的 50ms 節流寫入都整檔重寫,
初次全量 embedding 期間寫入放大最嚴重;跟「index.json 只放小資料」的設計初衷相悖。

**選擇**:拆到獨立 `cardbox/embeddings.json`(commit `6908ca2`)

**實作**:
- schemaVersion 1→2,走既有 `runUpgradeCheck` 自動備份 + migration;
  舊備份 zip 還原(內含 v1 index.json)後會自動再搬一次
- 背景 embedding 改批次落盤(20 筆/5 秒),不再每張卡重寫整檔
- index/embeddings 寫入共用 `createScheduledWriter`(mutationGen 防丟寫);
  關窗 flush 鏈補 `flushEmbeddingsNow`

**代價**:
- 資料夾多一個檔;備份/還原/搬資料夾要記得帶上(已在同 commit 接好)

**何時推翻這決策**:若 embeddings.json 也大到單檔重寫成本顯著(如 10k 卡 ~15MB 級),
再考慮二進位格式或分片,先量再動(§5.5)。

## 2026-07-16 — 借鑑 llm-gateway 模組:額度偵測、CLI 禁工具、codex 第三供應商

**背景**:多米把 Topoi 的問 AI 程式碼抽成通用模組(`E:\模組化\cli permission`),
抽出時混入了 AI NOTE(Python 版)踩坑後的三個機制,Topoi 自己反而沒有:
撞訂閱額度時 CLI 無聲重試像卡死(AI NOTE 曾因此三天零產出)、`claude -p` 沒關
agentic 工具(可能亂讀檔燒額度)、只支援 Claude 一種訂閱。

**選項評估**:
- A. 只修偵測與禁工具,不加 codex
- B. 三項都做,codex 併入既有 CLI 橋接(泛化而非複製一份)
- C. 引入 Agent SDK 拿結構化 RateLimitEvent(Python 版的做法)

**選擇:B**(多米核准)

**理由**:
- 額度偵測:字樣比對(usage limit / rate limit / quota…)+ 解析 `|<unix ts>` 重置時間,
  三種後端統一成 `AiUsageLimitError`;C 案要引 SDK 依賴、改整條呼叫鏈,過重
- 禁工具:Rust 端 `claude -p --tools ""` 硬關 + prompt 前導詞軟關;
  codex 用 `-s read-only -a never` + temp 空資料夾當工作目錄
- codex:spawn / 串流 / 取消 / 殺行程樹跟 claude 完全共用,只差命令建構與
  stdout 解讀(JSONL 抽 agent_message),泛化成 ask_cli.rs + cliBridge.ts 最省
- codex 子行程清掉 `OPENAI_API_KEY` 等環境變數,確保吃訂閱額度、不會無聲切 API 計費

**代價**:
- codex 的 `--json` 事件流是「完成時整筆吐 agent_message」,UI 上文字一次出現,
  沒有 claude 那種逐字串流
- 額度偵測是字樣比對,CLI 改版換措辭會失效(退化成原本的 180 秒看門狗,不會更糟)
- Rust 命令改名 `ask_cli_stream` / `cancel_ask_cli`;無呼叫端的 sync `ask_claude` 移除

**何時推翻這決策**:若 claude / codex CLI 提供穩定的結構化額度事件(如 stream-json
輸出),再把字樣比對換成結構化解析。

## 2026-07-17 — mac 相容性總掃修:平台分支集中 isMac、CLI 解析走安裝目錄探測、Cmd+Q 攔 ExitRequested

**背景**:首位 mac 使用者回報啟動失敗,根因是 fs scope 裡的 `**\cardbox` 反斜線 glob
在 macOS 編譯失敗(glob 引擎只在 Windows 把 `\` 當分隔符)。開發全程在 Windows,
於是全面掃了一輪「mac 會壞、Windows 測不出來」的地雷,一次修掉。

**修掉的東西**:
- capabilities fs scope 移除反斜線 pattern(啟動阻斷的直接根因)
- cli_resolve.rs(新檔,從 ask_cli.rs 抽出遷就 400 行上限):mac GUI app 的 PATH
  只有 /usr/bin:/bin 等四條,spawn 裸名 claude/codex 必失敗;改成常見安裝目錄探測
  (~/.local/bin、/opt/homebrew/bin、/usr/local/bin、npm-global、volta、bun、nvm)
  → login shell `command -v` 兜底(快取)→ 裸名
- 取消問 AI:unix 分支 spawn 時 process_group(0),cancel 時 killpg 整組收
  (對應 Windows taskkill /T,否則 claude 的 node 子行程孤兒化繼續燒 token)
- lib.rs 攔 RunEvent::ExitRequested(code=Some):mac 的 Cmd+Q 不觸發
  close-requested,closeGuard 的 flush 會被跳過;攔下後轉 win.close() 走原本
  關窗流程,所有視窗關閉後的 code=None 放行
- useGestures:isMac 時雙指捲動=平移、pinch(ctrlKey wheel)/⌘+捲動=縮放
  (觸控板沒中鍵,原本 mac 使用者完全無法平移);Windows 的滾輪=縮放與
  0.0015 手感常數一字未動
- useCardDrag:mac 的 Ctrl+click 是系統右鍵(會同時發 contextmenu),多選讓路
  只認 ⌘+click
- ShortcutsSettings / BubbleMenu tooltip 依平台顯示 ⌘ / Ctrl;CardEditor 補上
  表上宣傳已久但沒接線的 mod+B / mod+I
- 匯入管線 decodeBytes / 貼上路徑統一 CRLF→LF(\r 落盤會毀內容 hash 去重與
  embedding 快取)
- fsAdapter / dataLocation 分隔符判定 includes('\\') → startsWith('/')
  (反斜線是 APFS 合法檔名字元)
- tauri.conf.json 補 bundle.macOS.minimumSystemVersion;截圖失敗訊息加
  mac 螢幕錄製授權導引

**選擇:平台分支全部走 src/app/platform.ts 的 isMac,不做 runtime 設定開關**

**理由**:
- 行為差異是「平台慣例」不是「使用者偏好」,做成設定只會增加支援矩陣
- Windows 行為(包含手感常數)零改動,風險面只在 mac 分支

**代價**:
- unix 分支(cli_resolve、killpg、程序組)在 Windows 開發機無法編譯驗證
  (cross-check 卡在 C 工具鏈),只能靠 mac 實機建置驗證
- pinch 縮放靈敏度 0.01 是紙上推的,要 mac 實機調手感
- CLI 安裝目錄清單是快照,新的安裝方式出現要補(有 login shell 兜底,不會全斷)

**何時推翻這決策**:若 mac 使用者夠多到值得上 CI(GitHub Actions macos runner
做 cargo check + 打包),再把「Windows 開發、盲修 mac」的模式換掉。

## 2026-07-17 — Windows 環境差異總掃修:資料安全三重門、指標檔、AltGr/IME 守衛

**背景**:mac 掃完順勢掃 Windows。開發機自己就是 Windows,所以這輪找的是
「開發機沒事、其他 Windows 使用者的機器會中」的環境差異:OneDrive、防毒、
localStorage 被清、歐洲鍵盤、觸控螢幕、離線精簡機。

**修掉的東西**:
- 資料安全(最重的三條):
  - 自訂資料夾設定原本只活在 localStorage,被磁碟清理/重灌 WebView2 清掉後,
    app 靜默退回空的 %APPDATA% 還 seed 歡迎卡 → 使用者以為筆記全毀。
    新增 dataDirPointer.ts:設定時同步寫指標檔到預設資料夾,啟動時 localStorage
    落空就從指標檔回填
  - seed 歡迎卡改三重門(App.tsx):卡片數 0 + 磁碟上沒有 index.json +
    零讀取失敗,缺一不 seed —— 「看起來空」不准被固化成「真的空」
  - loadAll 讀卡失敗(OneDrive placeholder 離線)原本無聲吞掉,現在計數 +
    toast 警告;同步衝突副本檔(<uuid>-尾巴.md)不再被當新卡載入
    (讀卡迴圈抽到 cardLoader.ts,遷就 fsAdapter 400 行上限)
- 鍵盤:所有 (ctrlKey||metaKey) 快捷鍵補 !altKey(AltGr=Ctrl+Alt,德文鍵盤
  打 \ 會誤觸 Ctrl+\);全域 Esc 補 isComposing 守衛(注音選字按 Esc 原本會
  把整張卡關掉、組字丟失)
- 手勢:wheel 補 deltaMode 正規化(滾輪設「按行捲動」時縮放形同失效);
  觸控螢幕補單指平移 + 雙指 pinch(原本純觸控完全無法平移縮放),
  pointerType 守衛保證滑鼠路徑零改動,框選讓路給觸控平移
- CLI / 系統:cli_resolve Windows 端補候選目錄(claude native installer 的
  .local\bin\claude.exe、pnpm、volta、bun、scoop);taskkill 走 System32
  絕對路徑 + 失敗保底 child.kill();WebView2 installer 改 embedBootstrapper
  (離線 LTSC 機原本裝完打開白畫面)
- 匯出:sanitizeFilename 與 dialogs.rs 雙層擋 Windows 保留裝置名(標題叫
  con 的卡原本會讓整批資料夾匯出中止);同批撞名比對改 lowercase;
  匯出 HTML 字型鏈補 Microsoft JhengHei
- atomicWrite 的 rename 加 3 次短退避(OneDrive/防毒毫秒級鎖窗)

**選擇:seed 守衛用「三重門」而不是「偵測到異常就跳修復精靈」**

**理由**:
- 三重門是純防禦,不加新 UI、不改正常路徑;修復精靈是新功能,等真的有使用者
  中招再說
- 指標檔 + 三重門的組合已把「感知資料全毀」壓到:僅剩「指標檔也一起被刪」
  的窄情境,而那需要使用者手動刪 %APPDATA%

**代價**:
- OneDrive placeholder / 衝突副本 / 指標檔情境在開發機上造不出來,只能靠
  單元測試等級的信心 + 使用者回報驗證
- 觸控手勢無實機可測(pointerType 守衛保證了最壞情況 = 觸控仍不完美,
  但滑鼠不受影響);觸控 tap 清空選取尚未做
- conflictCopy 判定是「UUID 開頭 + 尾巴」啟發式,同步軟體改命名格式要跟進

**何時推翻這決策**:出現第一台真實中招機器後,依實際情境把三重門升級成
修復引導畫面(顯示「找不到先前資料夾 <path>,重新指定或還原備份」)。

---

## 2026-07-26 — 模型型號一律不寫死:CLI 不指定、API 打 /models 問端點

**背景**:模型型號半年換一輪。任何寫進 code 的型號字串(預設值、fallback、
提示文字)都會愈放愈舊,而且改了預設也不一定生效 —— 設定 UI 常把後端算出的
預設值填進輸入框,使用者按一次儲存就凍成「使用者指定值」,之後改 code 對那台
機器完全沒作用。這次照著 `E:\AI NOTE\docs\model-latest-playbook.md` 逐條對過
Topoi 的三條取用管道。

**選項評估**:
- A. 定期人工更新寫死的型號 / 提示字串
- B. CLI 端填別名(`opus` / `sonnet`),由 CLI 自己解析成該系列最新版
- C. CLI 端完全不指定型號,API 端加 `/models` 偵測讓使用者從現行清單挑

**選擇:C**

**理由**:
- **claude CLI**:`ask_cli.rs` 只傳 `-p --tools ""`,不傳 `--model`,吃登入帳號的
  預設模型。比別名更省事 —— Topoi 沒有 low/mid/high 成本分級的需求,不需要
  用型號去區分工作量級,也就沒有必要指定任何東西
- **codex CLI**:型號選填,留空就不組 `-m` 參數,跟著 codex 版本走
- **OpenAI 相容端點**:唯一「真的能發現新模型」的地方是端點自己的 `GET /models`。
  加一顆「抓取模型清單」按鈕打過去拿現行清單(有 `created` 就排新→舊),
  讓使用者點選。**不猜、不自動代入、不設預設型號**
- 順手把 PRESETS 裡的範例型號整組刪掉(`gpt-4o-mini` 等)。既然按鈕能問到
  現行清單,留一組半年後就過期的字串只會誤導

**代價**:
- 不是每家端點都有 `/models`(自架代理可能沒有),抓失敗就顯示錯誤訊息、
  靜默退回手填 —— 手填那條路永遠不擋
- CLI 端不指定型號 = 放棄用型號做成本分級的可能。真的需要分級時要明確填型號,
  填了就照填的走(codex 已保留這個口)
- 清單是「端點宣稱可用」,不代表你的 key 有權限用。真正的驗證還是靠
  旁邊的「測試連線」

**何時推翻這決策**:如果將來 Topoi 要按任務輕重分派不同等級的模型
(例如摘要用便宜的、問答用貴的),就得回頭在設定裡明確指定型號;
那時 CLI 端改填別名(`haiku` / `sonnet` / `opus`)而不是寫死完整 ID。

## 2026-08-16 — CLI 子行程自己組 PATH:node shim 起不來的 exit 127

**背景**:mac 使用者回報設定頁「測試連線」失敗:
`codex exit Some(127); stderr=env: node: No such file or directory`。
2026-07-17 那輪修的是「找不找得到 codex」(cli_resolve 的安裝目錄探測),
漏掉「找到了跑不跑得起來」:npm 裝的 codex / claude 是 `#!/usr/bin/env node`
的 shim,子行程繼承的是 GUI app 那條只有 `/usr/bin:/bin:/usr/sbin:/sbin` 的 PATH,
shebang 的 env 找不到 node 就 127。路徑解析修得再準也沒用。

**選項評估**:
- A. 學 Windows 那招,往 npm 套件裡挖原生 codex binary 直接 spawn(繞過 node)
- B. spawn 前替子行程組一條含 node 的 PATH
- C. 一律透過 login shell 跑 `zsh -lc "codex ..."`

**選擇:B**

**理由**:
- A 只救得了 codex(有原生 binary),claude 是純 node CLI 照樣死;而且 npm
  套件的 vendor 佈局已經改過一次(見 find_codex_exe 的兩種佈局),再賭一次不划算
- C 等於把 prompt 與參數交給 shell 解析,踩回 quoting 地獄,也違背「prompt 走
  stdin 不進命令列」這條既有決策
- B 一次修好兩個 provider,而且跟已經在跑的解析邏輯共用同一批目錄知識
- 沒有實機可測(見代價),所以 B 做到底:組完 PATH 還找不到 node,就反過來
  用 `resolve_unix("node")`(同一套探測 + login shell 兜底)找 node 本身,
  把它的目錄插到最前面 —— 寧可多掃幾個目錄,不要讓使用者再回報一次

**代價**:
- login shell 兜底多跑一次 `$SHELL -lc`(已快取,整個 app 生命週期一次)
- 目錄清單一樣是快照,新的 node 安裝方式出現要補
- 跟 2026-07-17 同樣的老問題:unix 分支在 Windows 開發機無法編譯驗證,
  只能靠 mac 實機建置驗證
- 真的沒裝 Node.js 的使用者還是會 127,所以錯誤訊息加了一句白話提示

**何時推翻這決策**:若哪天 claude / codex 兩邊都改發原生 binary(不再需要
node),這整套 PATH 補丁就可以拆掉,退回裸 spawn。

## 2026-08-26 — 卡片分成「筆記區 / 原文區」:預設模板 + divider block + 原文獨立捲動

**背景**:多米的實際筆記流程是「貼原文 → 在原文上畫重點 → 往上用子彈寫成自己的話 →
把原文收進 toggle 折起來」,最後那步(剪下原文、貼進 toggle)純機械勞動、最花時間也
最容易貼歪。同時回報三個問題:粗體字上不了螢光(會變成字面的 `==字==`)、畫重點之後
卡片會變高一點、原文跟筆記共用同一條捲軸,滑到原文下方就看不到上面的筆記可以寫。

**選項評估**:
- A. 只寫文件教學,流程照舊
- B. 固定模板 + 新增 divider block + 原文 toggle 自己捲動
- C. 把卡片改成上下兩個獨立編輯器窗格

**選擇:B**

**理由**:
- C 會直接違反 §3.2「全域只有一張卡片掛 Slate」—— 一張卡兩個編輯器,IME、selection、
  undo 全部要重做,代價遠大於收益
- 分隔線做成真的 block(md 寫 `---`)而不是「內容是 --- 的段落」:上下兩區的界線
  要能被排版、匯出、遠景 canvas 各自認得,當成純文字就每個地方都要各自猜
- 原文 toggle 預設「展開」而不是收合:原文一開始就貼在 toggle 裡,省掉最後剪貼那步;
  summary 用 sticky 釘住,捲到深處還看得到這是哪一區
- 原文區用 `max-height + overflow` 加上 `data-scroll-region` 標記,讓 useGestures 的
  wheel 先讓給它。順帶好處:貼一篇長原文不再把卡片撐成幾千 px 高

**代價**:
- 動到 §5.2 的名單:`src/canvas/useGestures.ts`(wheel 多一條分支)、
  `src/card/markdown/parser.ts`(行內解析改遞迴)。兩處都事先跟多米確認過
- wheel 每次要對「畫面上的捲動區」做 rect 命中測試。因為預覽狀態的卡片內容是
  pointer-events:none,`e.target` 永遠是畫布,只能靠座標比對。DOM 上的捲動區數量
  等於視口內展開著 toggle 的卡數(幾十個上限),量測成本可接受
- 新卡不再是空白卡,三支 e2e(block-dnd / batch-a-dnd / card-manual-height)的
  fixture 要先清掉模板才能測「空白卡」行為
- 模板目前寫死在 `src/card/cardTemplate.ts`,還不能自訂(多米:先用順了再開設定)

**何時推翻這決策**:若模板需要因主題而異(讀書筆記 / 會議記錄 / 日記各一套),
就把它搬進設定頁做成多套模板,`newCardMd()` 改成吃模板 id。

## 2026-08-26 — 行內 markdown 改遞迴解析;`***x***` 特判

**背景**:序列化是「內到外」層層包的(code → italic → strike → highlight → bold),
所以「粗體 + 螢光」寫成 `**==字==**`;但解析是平的一條 regex,只比得到最外層的 `**`,
內層 `==…==` 原封不動變成字面文字 —— 畫面上就是螢光消失、`==` 直接顯示出來。
不只粗體+螢光,任兩個 mark 疊在一起都壞。

**選項評估**:
- A. 只放寬 `==…==` 讓它吃得下 `**`(治單一症狀)
- B. 解析改遞迴:比到一個 mark 就把內文丟回同一支解析,marks 疊上去
- C. 換成 CommonMark 等級的 delimiter-run 演算法

**選擇:B**

**理由**:
- A 每多一種組合就要再補一次,而使用者實際會疊的組合是開放集合
- C 要引一整套 inline parser,對「一張卡幾行字」的規模是過度工程
- B 只多約 40 行,所有組合一次到位;bold 的內文放寬成「非貪婪、不跨行」就吃得下
  巢狀的 `*` 與 `` ` ``
- `***x***` 另外特判:`**`(bold)和 `*`(italic)共用星號,這個形狀同時是
  「粗體包斜體」和「斜體包粗體」,一般 delimiter 比對無解。序列化端只會產生
  這一種形狀,直接特判最省事

**代價**:
- 每層遞迴要 new 一個 RegExp(帶 g 旗標的實例有 lastIndex 狀態,不能共用)
- 遠景 canvas 那支平行的解析器(cardMarkdownParse.ts)要同步改,兩邊規則得一起維護
- 深度上限寫死 6 層,超過就當純文字(正常內容疊不到)

## 2026-08-26 — 合併匯出的「位置順序」改用 XY-cut 版面閱讀順序

**背景**:合併複製多張卡時,沒有連線的卡照全域 y→x 排。白板上的卡通常排成好幾直行
(一本書一行、一個主題一行),直行之間 y 值互相交錯,y→x 排出來就會左一張右一張跳。

**選項評估**:
- A. 維持 y→x
- B. 依使用者點選的先後順序
- C. XY-cut(文件版面分析拆報紙欄位那套):找最寬的空白帶切開,遞迴,先左/先上

**選擇:C**

**理由**:
- B 對框選(拉一個矩形)沒有意義,而框選是主要用法
- C 在直行排列時會先切成行、行內再由上往下,正好是眼睛看的順序;單行排列時
  結果等於 y→x,所以舊行為零改變(既有單元測試全過,含 2026-07-03 的真實白板回歸)
- 連線優先的既有規則不動:XY-cut 只取代原本「照位置」那一段比較鍵

**代價**:
- 排列成整齊格狀時,是先切行還是先切列取決於哪邊空白帶較寬,直覺上會有一點賭
- 空白帶門檻寫死 24px,卡片貼得極近時會退回 y→x 攤平

## 2026-09-04 — 筆記預設位置搬出 %APPDATA%:安裝程式碰不到的地方才放使用者資料

**背景**:2026-09-02 覆蓋安裝 0.1.5 時,Windows 的解除安裝步驟把
`%APPDATA%\tw.domi.cardbox` 整包刪掉。同一秒 `%LOCALAPPDATA%\tw.domi.cardbox`
(WebView2 設定檔)也被重建。連鎖反應:

1. 筆記檔沒了
2. localStorage 沒了 → 記著「自訂資料夾在 OneDrive\文件\cardbox」的設定也沒了
3. 2026-07-17 為了防第 2 點而做的「指標檔」也沒了 —— 它就放在
   `%APPDATA%\<identifier>\cardbox\` 裡面,跟資料同一個資料夾

app 開起來看到空資料夾,判定為全新安裝,seed 了歡迎卡。使用者看到的是
「更新一下,幾十張筆記全不見」。救生艇綁在船上,船沉了一起沉。

**選項評估**:
- A. 想辦法讓 NSIS 解除安裝不刪 app data(改 bundle 設定 / 自訂 NSIS 腳本)
- B. 資料留原地,只把指標檔搬到刪不掉的位置
- C. 預設資料位置整個搬出 `%APPDATA%\<identifier>`,搬到 `$HOME/Topoi`

**選擇:C**(指標檔也跟著搬,等於含 B)

**理由**:
- A 治標:靠的是安裝器的行為,換 Tauri 版本、使用者手動解除安裝勾了「刪除資料」,
  都會再犯。而且我們控制不了使用者按哪個鈕
- 筆記軟體的資料放在「安裝程式的作用範圍內」本身就是設計錯誤。Obsidian 把
  vault 放使用者選的地方,不是 AppData,就是這個道理
- 對齊 CLAUDE.md §0:「即使這個 app 死了,使用者的卡片必須是可讀的 markdown 檔」——
  放在 `C:\Users\<你>\Topoi\cardbox\cards\*.md`,使用者自己找得到、看得懂、備份得了
- 不選「文件」資料夾:多米的文件被 OneDrive 接管,「檔案隨選」會把不常開的檔
  抽成雲端佔位符,app 讀檔會失敗。要同步的人仍可到設定頁手動指到雲端資料夾

**代價**:
- 需要一次性搬遷。條件訂得很嚴(新家沒有 index.json、舊家有,才搬),
  舊家不刪留當備份 —— 寧可留兩份也不要有任何機會用舊蓋新
- 搬遷發生在「這一版第一次啟動」。如果安裝程式在那之前就把舊家刪了,就沒得搬 ——
  所以這一版發布時要提醒使用者先自行複製一份(已代為複製)
- fs scope 的 glob 是 `**/cardbox`,新路徑照樣命中,不用改權限;但這也代表
  「資料夾一定要叫 cardbox」這個隱性約束還在

**何時推翻這決策**:若之後改成「使用者第一次啟動就自己選 vault 位置」
(Obsidian 模式),這裡的預設值就退化成「使用者沒選時的建議值」。

## 2026-09-04 — 原文區升格成專用區塊,不再是一般 toggle

**背景**:2026-08-26 的模板用一般 toggle 當原文區。實際用起來三個問題:
標題「原文」是可編輯內容(改得掉、刪得掉,結構就認不出來了)、空的時候露出
英文 placeholder、視覺上跟一般 toggle 沒區別,看不出是固定版型的下半部。
多米要的是「固定化、有明顯區隔的上下兩區」。

**選項評估**:
- A. 保持 toggle,只改樣式
- B. 新增專用 `source` block:標題列是 chrome、有自己的捲軸、不可編輯標題
- C. 卡片切成上下兩個獨立的 Slate 編輯器

**選擇:B**

**理由**:
- C 違反 §3.2(全域只有一張卡片掛 Slate),IME / selection / undo 全要重做,
  代價遠大於收益
- A 治不了「標題可被改掉」這件事 —— 而結構認不出來,滾輪分離、合併複製剝原文
  這些依賴「哪一段是原文」的功能就全部失準
- B 的關鍵設計:標題列放在捲動框「外面」。所以捲原文時標題不動、上半部筆記
  也完全不動 —— 這正是多米要的「對照著寫」手感,而且不需要 sticky 那類補丁
- 落地格式仍是 `<details>`(Obsidian / GitHub 都認得),靠
  `data-topoi="source"` 屬性區分。另外加一條:`<summary>原文</summary>` 的
  舊 toggle 自動升級成原文區,多米先前手做的卡不用回頭一張張改

**代價**:
- `<details>` 的解析散在三處(近景 parser、遠景 canvas parser、合併複製的剝除),
  三個 regex 要一起維護
- 「summary 是原文就升格」會誤傷:真的只是想做一個叫「原文」的普通 toggle 的人,
  會拿到固定區塊。以這個 app 的用法來說,判斷是划算的
- 原文區高度上限寫死 360px,還不能由使用者調

```
## YYYY-MM-DD — 一句話決策標題

**背景**:為什麼會碰到這個問題

**選項評估**:
- A. ...
- B. ...
- C. ...

**選擇:X**

**理由**:
- ...

**代價**:
- ...

**何時推翻這決策**:(可選)
```

---

## 2026-10-29 — 改名「藕記」+ 蘋果風 UI(多米核准)

**決定**:對外名稱由 Topoi 改為「藕記」(蓮藕系列,跟茄記同一家族);外觀從 Heptabase 風改為蘋果風,主色由品牌綠 #1f8a5b 改為藕荷 #8b5a71。

**為什麼是蓮藕**:藕斷絲連 —— 卡片拆得很碎、彼此仍連著,正是卡片盒精神;橫切面的孔洞延續舊 logo 的節點網絡意象。洋蔥被否決:一層包一層是階層,正好是盧曼反對的結構。

**只改看得到的名字,三樣刻意不動**:
- `tauri.conf.json` 的 `identifier`(`tw.domi.cardbox`)與 `productName`(`Topoi`):identifier 一改就換了資料與 WebView 儲存位置;productName 牽動安裝程式的升級判定,改了可能裝成第二個 app 而不是覆蓋升級。視窗標題改成藕記即可。
- 預設資料夾 `$HOME/Topoi`(`dataDirBases.ts` 的 `HOME_SUBDIR`):改了 app 會去找新資料夾、看到空的就 seed 歡迎卡 —— 正是 2026-09-04 事故的翻版。
- MS Store 的 `msix/identity.json`:displayName 必須等於 Partner Center 保留名稱,要先在 Store 後台改名才能動。

**蘋果風怎麼落地**:不逐條改近 4000 行的 App.css,另開 `theme-apple.css` + `theme-apple-overlays.css` 疊在後面載入,只蓋外觀(毛玻璃 chrome、系統字、分段控制、圓角浮層、spring 動態),不動版面與行為;要退回把 main.tsx 的兩行 import 拿掉。卡片本體維持實心(html-to-image 快照拍不出 backdrop-filter)。

**同日補改**:`src/canvas/` 裡 4 處寫死的舊綠色(Minimap 視框、CanvasLayer 與 cardCanvasRenderer 的遠景選取框)依 CLAUDE.md 5.2 先問過多米,核准後只換色碼,邏輯沒動。

**待辦**:深色模式還沒做(App.css 有約 390 處寫死顏色,要先收成 token)。

---

## 2026-10-29 — 蘋果風 UX 五項(多米核准「都做」)

1. **頂部工具列**(`TopToolbar.tsx`)取代浮動搜尋框與兩側貼邊 tab:卡片庫開關、品牌、搜尋(全文/語意改成框內分段控制)、時光機、問 AI、新卡片、設定。夾在兩側面板之間,變窄時用容器查詢收起按鈕文字。
2. **最近編輯**(`library/RecentCards.tsx`):卡片庫頂端列最近改過的 5 張,點了飛過去並進編輯;不在白板上的開放大編輯。
3. **放大編輯右側資訊欄**(`card/CardInspector.tsx`):連進來、連出去、意思相近、標籤。意思相近用該卡已算好的 embedding 比對(`semanticNeighbors`),不觸發模型下載。標籤只顯示不編輯,避開「編輯器 flush 蓋掉 metadata」的舊坑。
4. **縮放控制**(`ZoomControl.tsx`):右下「− % +」,點百分比回 100%。放右下不放左下,因為左下已有效能 HUD 與 snapshot 進度條。
5. **設定頁**改 macOS 系統設定版型:左分類、右內容。

**時光機的近似**:真正的「30 天沒看過」需要記錄最後瀏覽時間,要動 cardStore 資料模型(要先問),這版先用 updatedAt(最後編輯)近似,見 `timeMachine.ts`。

**順手修的**:跳到卡片改成置中在「可見白板區」(扣掉面板與工具列),以前側欄開著時卡會被擺到面板底下。建卡流程抽到 `card/createCard.ts`,白板右鍵與工具列共用。

**同日修掉的舊 bug(多米核准)**:在卡片上打完字、立刻按「開啟為全螢幕」,剛打的字會消失(原版 3254f14 就有)。原因是放大編輯從 store 讀內容時,小卡編輯器還沒過 checkpoint。修法:`uiStore.setFullscreenCardId` 先呼叫 `flushActiveEditor()`(關窗 flush 用的同一支),所有開放大編輯的入口一次修好;e2e smoke 加了回歸測試。

---

## 2026-10-29 — 插圖接進 App

多米用 ChatGPT 生了 10 張(提示詞文件另存)。App 內 7 張裁邊、縮成顯示尺寸 2 倍、轉 WebP(每張 8–28KB),集中在 `src/assets/illustrations/`:空白板(`EmptyBoard.tsx`,一張卡都沒有時出現)、沒有標籤(標籤庫)、沒有連結(放大編輯資訊欄)、時光機提示卡(`TimeMachineHud.tsx`,取代原本一行 toast)、新手上路的「藕記想解決的三件事」三張。另外 4 張宣傳圖放 `docs/brand/marketing/`,不進 bundle。樣式在 `theme-apple-illustrations.css`;插圖都放在淺色面上,之後做深色模式要一起調。

---

## 2026-10-30 — Section 標題搬到框外;主畫面對齊「藕記 蘋果風設計稿」第一輪

**Section 標題搬到框線上方外側**(多米對照 Heptabase 要求)。原本標題在框內左上,section 整層 `zIndex:-1` 墊在卡片下,卡片靠近頂端就蓋住它;遠景時 `CanvasLayer` 把卡片畫成色塊、疊在整個 world 之上,標題更被白塊壓爛。框外上方通常沒有卡,遠景色塊也畫不到那裡,所以**不用動 `src/canvas/` 的圖層順序**就解掉。標題與拉線鈕排成一列一起反向縮放(原點左下,往框外長),框縮得比標題窄時鈕跟在標題後面不重疊。抽成 `src/section/SectionHeader.tsx`,`SectionFrame.tsx` 401 → 約 350 行。

**對齊設計稿(只做不影響卡片內容的部分)**:卡片圓角 14 + 常駐淡陰影,選中 / 編輯中加 `0 10px 30px` 浮起陰影(`.is-lifted`);section 改淡藕荷底 8%、圓角 18、1px 淡框(設計稿無框,但空 section 只靠底色會糊掉);效能統計列(左下 cards / DOM / draw)改成只在 dev 顯示。

**刻意沒照設計稿做的**:
- 清單圓點維持藕荷實心點(2026-09-11 多米定的),設計稿是一般圓點
- 縮放控制留在右下(見上方 ZoomControl 條目:左下有預覽快取進度條),設計稿在左下
- 「最近編輯」不放回側欄(多米同日要求拿掉),設計稿有

**多米同日拍板**:
- 卡片字級選折衷:H1 32→20、內文 16→14、內距 20/32→18/22(設計稿是 15 / 13)。只套白板上的卡,放大編輯維持原本大字
- 白板加點陣:22 世界單位間距、跟相機一起動、點固定 1 螢幕 px,縮放 0.4 以下淡出(改 `InfiniteCanvas.tsx` 容器背景,多米核准)
- 快照快取 key 加 `CARD_STYLE_VERSION`(`cardSnapshotCache.ts`,多米核准):快照存磁碟跨啟動沿用,key 只認卡片欄位,改卡片 CSS 時沒編輯過的卡會在遠景一直顯示舊樣式。**之後改卡片外觀要把這個版本號 +1**

同日另外三件小修:設定頁左側分頁圖示統一藕荷;卡片庫拿掉「最近編輯」、tile 右鍵可刪卡(`LibraryTileMenu.tsx`,刪除走 `deleteCards`;庫裡的卡沒有 placement,刪了不進 history);新手上路的操作對照補內距(群組變白卡後標題與列貼死在左緣)。

---

## 2026-10-31 — 多米五項需求批次:卡片庫多選、筆記卡兩格、問題集、語音輸入

**卡片庫多選**:選取另開 `library/librarySelection.ts`,不共用白板的 `selectionStore`。白板選取的卡一定有 placement,MultiSelectToolbar 會拿去算 bbox;庫裡的卡大多沒有,混進去會算出 Infinity。刪除仍走 `deleteCards`。拖多張時 dataTransfer 帶 JSON id 陣列,落點排成方陣。`InfiniteCanvas.tsx` 只改了 `onCanvasDrop`。

**筆記卡上下兩格**(多米選 C「真正兩格」,實作改走版位):

- A/B. 純 CSS:標題 sticky top、原文面板 sticky bottom
- C. Slate 加 note 容器,兩格各自是捲動框

**選擇:畫面照 C,做法用 sticky**。多米要的是「兩格同時看得到、各捲各的、比例可調」,sticky + 可拖的面板高度就做得到。C 要改 parser / serializer / 遠景解析器、讓所有編輯操作的 path 深一層,還要升級舊卡,代價差很多,畫面卻一樣。

- sticky 要掛在 `.cardbox-block-wrap`(DraggableBlock 包的那層),掛在 h1 / 面板本身黏不動
- 兩格各往外吃一個容器 padding,不然捲過去的字會從縫裡露出來
- 面板高度是一個全域旋鈕(`uiStore.sourcePaneH` → CSS 變數 `--cb-source-h`),不分卡存;上限再壓 45vh
- 有原文區的卡 auto-fit 封頂 720px 並可捲,不然卡片一路長高,兩格就不同時在畫面裡
- **代價**:預覽(未編輯)不捲動,所以沒有釘住;拖面板標題列同時兼收合,拖超過 4px 才算調高度

**何時推翻**:多米用一陣子還是覺得界線不夠硬(例如要禁止把 block 拖到原文區下面),再上 C。

**問題集**:格式用 `- [?] 問題 [[卡片id]]`,不發明新容器。Obsidian 當自訂任務狀態、GitHub 當純文字。答了沒從行內有沒有 wikilink 算,不存狀態(同 noteStatus)。指向卡片會經由現成的 `wikilinkSync` 變成真連線。這批只做格式與手動指向;「找答案」(語意搜尋)與「問 AI 生答案卡」下一批。遠景 canvas 還沒認得問題行(`src/canvas` 要先問)。

**語音輸入走雲端 API(多米核准)**:CLAUDE.md §1 禁的是背景自動送出與雲端 embedding;語音是使用者按下錄音才送,跟「問 AI」同一類。不用 transformers.js 本機 whisper:中文品質與速度差一截,模型還要先下載。

- 轉錄打 OpenAI 相容端點 `/audio/transcriptions`,吃設定頁同一組 key(就算問 AI 選 CLI 也要填);潤飾走使用者選的 AI 引擎
- 入口:工具列麥克風 + `Ctrl+Shift+M`。編輯中插在游標處(`editingStore.registerActiveEditorInsert`,照 flush 的老模式),否則開新卡。沒做卡片工具列上的第二顆麥克風,工具列那顆已經會看情況決定落點
- MSIX 加 `DeviceCapability microphone`;新增 `src-tauri/Info.plist` 的 `NSMicrophoneUsageDescription`
- macOS 另加 `src-tauri/Entitlements.plist`(只有 `com.apple.security.device.audio-input` 一條),`tauri.conf.json` 用 `bundle.macOS.entitlements` 指過去。公證版簽章時 Tauri 會開 hardened runtime,少這條的話使用者按了允許也拿不到麥克風
- **未驗證**:桌面版實際錄音。Windows 要確認 WebView2 有跳權限視窗;macOS 要等下一次推 tag 的 CI 公證跑過才知道 entitlement 有沒有生效

### 同日第二輪(多米實機試用後)

**筆記卡改成真的三格**。第一輪的 sticky 版本,原文面板浮在筆記上、筆記從它底下捲過去,多米說「不像三個區塊」。這輪改成三格各佔一塊、互不重疊:外框不捲,contenteditable 本身當第二格(筆記)的捲動框,標題與原文兩個 block 絕對定位到捲動框外面的上、下。文件結構仍然沒動。要注意的地方:

- contenteditable 必須是 `position: static`(Slate 給的 inline relative 要 `!important` 壓掉),不然絕對定位的兩格會以它為基準、跟著筆記一起捲
- 游標捲進視線改用自己的 `scrollCaretWithinPane`:Slate 預設沿 DOM 祖先找捲動框,在原文裡打字會連筆記那格一起捲到底
- auto-fit 不能再量 contenteditable(它是固定高的框),改算「標題格 + 筆記內容 + 設定的原文格高」,並加 MutationObserver 聽打字
- 白板卡 padding 被 theme-apple.css 的 `.cardbox-card .cardbox-card-body` 蓋回來,選擇器要多疊一層 class
- 第一輪的 sticky 寫法整段移除

**原文不能收合的 bug**:放開滑鼠時就切一次收合,緊接著的 click 打在剛收合好的標題列上又切回來。改成只在 click 切換。

**麥克風搬到卡片工具列**(問 AI 左邊),頂部工具列那顆拿掉,`Ctrl+Shift+M` 保留。從卡片按下的錄音,文字一定進那張卡:正在編輯就插在游標處,沒在編輯就直接改 markdown,接在筆記區最後(`voice/appendToNotes.ts`,插在原文區之前)。進編輯沒有指定落點時,游標改停在筆記區最後一行,不再掉進原文區。

CardEditor.tsx 目前 398 行,貼著上限;下次要在裡面加東西前先拆。

### 同日第三輪(多米第二次實機試用)

- **筆記格滾輪捲不動**:白板的滾輪處理只捲標了 `data-scroll-region` 的框,其他交給「編輯中卡片的外框」。三格版位下外框不捲、捲的是 contenteditable,它沒標記,滾輪就落空。補上標記即可,`src/canvas/useGestures.ts` 沒動
- **原文標題列鼠標**:整條都能拖、展開時整條是上下箭頭。改成整條是收合按鈕(手指),只有中間握把能拖(上下箭頭)。點跟拖分開後,第二輪那個「放開滑鼠切一次、click 又切回去」的 bug 也不會再發生
- **編輯前後長得一樣**:預覽改用同一套三格(`SplitCardBody.tsx` + MarkdownView 的 `split` 模式)。預覽的 DOM 是自己畫的,可以直接包成三個框用 flex 排;編輯中只能用定位。兩邊的尺寸規則對齊後實測逐像素一致。預覽的筆記格與原文格也能用滾輪捲,位置跟編輯中共用同一份記憶
- **筆記短時中間空一大塊**:原文格改成「至少 `--cb-source-h` 高,筆記短就往上長補滿」;收合時「▶ 原文」排在筆記格裡、緊接筆記。編輯中靠 JS 量筆記內容高(`--split-notes-h`),預覽靠 flex 自然達成
- **第一格色帶(多米選 A 案)**:工具列與標題合成一塊淡藕荷底(`--cb-note-band`)。筆記卡的工具列底色常駐,只有按鈕 hover 才出現
- **右鍵選單加「問題集」**(`src/canvas/CanvasContextMenu.tsx`,多米指名要加,只多一個項目)
- 快照版本號 `CARD_STYLE_VERSION` s2 → s3(10-30 定的規矩:改卡片外觀要 +1)

CardEditor.tsx 剛好 400 行。下次要在裡面加東西,先把 slash / card-ref 兩個選單的 state 抽成 hook。

### 同日第四輪(多米看設計稿選 A 版)

- **原文格不再是卡中卡**:多米說第二格看起來包住第三格。原因是原文面板有自己的框線、圓角,左右底三邊又內縮 16px。改成平鋪一層:跟筆記格同寬、貼齊卡片左右與底部,暖灰底,上緣一條 1px 界線。收合時的「▶ 原文」維持原本的小面板
- **拖曳帶**:握把從原文標題列中間搬到原文格上緣,變成一條 12px 的淡藕荷帶子,整條可拖;標題列整條只管收合
- **第一格收緊**:筆記卡工具列只留按鈕高度,標題貼著工具列、底下多留一點。只限白板卡,放大編輯不動
- 快照版本號 `CARD_STYLE_VERSION` s3 → s4
- 設計稿(A 平鋪三層 / B 同款段落標頭 / C 頁籤)放在 Artifact 畫布,C 會讓三格不同時出現,只當備案

### 同日第五輪(多米第三次實機試用,七項回饋)

- **原文格高度改成每張卡自己記**(`card.metadata.sourcePaneH`),推翻同日第一輪「全域旋鈕」的決定。多米拖一張卡的握把,旁邊那張也跟著動,他當 bug 回報。拖的過程只改這張卡(或放大編輯容器)身上的 `--cb-source-h`,放開才寫一次 metadata;`uiStore.sourcePaneH` 留著當沒調過的卡的預設,塞在 `:root`。auto-fit 算卡高時同樣先讀這張卡的值(`sourcePaneHeightOf`)
- **原文區不給 ⠿ 把手**:它是固定區塊,hover 浮出把手會被當成可刪、可轉換的零件。`DraggableBlock` 對 `source` 只留 wrap(三格版位的 CSS 靠 `:has(> .cardbox-source)` 定位),把手與區塊選單都不給
- **收合的「▶ 原文」跟展開時同一條**:橫滿整張卡、平的、上緣一條線,左右用負 margin 吃掉第二格的內距。前一輪留著的小面板讓多米覺得兩個狀態不是同一個東西。位置維持「接在筆記後面」,沒改
- **完成卡左側深色條畫到一半**:那條是 `inset box-shadow`,inset 陰影畫在子元素背景底下,原文格有自己的底色,整條在原文格那段就被蓋掉。改成卡片自己的 `::before` 疊最上層,圓角一樣跟著裁
- **白板卡字級改照多米慣用的編輯器設定**:行高 1.6、段距 0、H1 16 / H2 15 / H3 14 / 內文 14 / 表格 14;原文格段落也走同一套,不再比筆記小半號。10-30 定的 20 / 14 折衷作廢。放大編輯維持大字。快照版本號 s4 → s5
- **右鍵選單加「空白卡片」**(問題集下方):模板只有 `# ` 加一個空段落,內文是一般段落,沒有子彈、沒有原文區,所以不套三格、不判草稿。給「一段話自己成一張卡」的內容用(戒律、引文)
- **問題集要重做**:多米只說要重做,沒說成什麼樣,這輪沒動,等他選方向

驗證:tsc、eslint、vitest 187 全過;瀏覽器實測六項(拖握把只動自己那張卡、原文區沒有把手、收合橫幅、完成卡邊條全高、字級、空白卡片進編輯是 H1 + 段落)。

### 同日第六輪(問題集改問答兩格,多米選 A 案)

三個方向:A 問答兩格(沒答的在上、答過的在下,點答過的跳答案卡)、B 只重做外觀、C 一問一卡(每條問題生一張小卡掛在旁邊)。多米選 A。

- **資料不加任何欄位**:仍是 `- [?] 問題 [[卡片]]`。「哪一格」從行內有沒有 card-ref 算,「順序」就是 markdown 的順序 —— 規則是答過的排在後面。所以預覽跟編輯對同一份 markdown 畫出同一個結果,不用存分組
- **答過的自動搬下去**:編輯器在每次 value commit 後檢查(`questionSetOrder.ts`),有「答過的後面還有沒答的」就把那條沒答的(連同縮排子項)搬到前面,一次搬一組,下一輪 onChange 再查,直到順序對了為止。游標跟著節點走。問題之間夾了段落、標題的卡不搬,免得把使用者排好的段落搬亂
- **兩條標頭用 CSS 畫**:編輯中一張卡只有一個 Slate,沒辦法包兩個容器。標頭「問題 n」「已回答 n」畫在第一條沒答的、第一條答過的 wrap 的 `::before`,文字(含數量)由 CardEditor 用 CSS 變數餵進去;預覽直接畫 div。兩邊量過逐像素一致
- **點答過的整列跳答案卡**:預覽裡那一列可點,跳卡的邏輯從 CardRefChip 抽成 `jumpToCard.ts` 兩邊共用。pointer 事件要在列上攔住,不然卡片層會把它當成「單擊進編輯」
- **CardEditor 從 400 行瘦到 260**:slash 與 `[[` 兩個選單的 state、過濾、鍵盤抽成 `useEditorMenus.ts`(同日第二輪就說要做的)。行為沒變
- 標題帶沿用筆記卡的淡藕荷色,工具列色帶常駐,一眼分得出主軸卡

驗證:vitest 191 過(questionSet 新增分組 / 排序 / 分區 4 條)。瀏覽器實測:亂序的卡一進編輯就自動排好、Esc 後 markdown 存的是排好的順序並且連線自動長出來、預覽與編輯的標題帶與兩條標頭位置一致、點已回答列跳到答案卡。

### 同日第七輪(問題集再改:問題模組 + 拉線作答)

多米看了問答兩格的實品,五條回饋:標題要是固定區塊;問題與回答要做成固定模組;問題照編號排、答了不換位置(順序就是結構),只換左邊的圖示;列與列太擠;要能從問題拉一條線到卡片上。

- **拿掉自動搬位**:第六輪「答過的自動搬到下格」整段移除(`questionSetOrder.ts` 刪掉)。問題的順序是使用者排的結構,程式不動它。答過的只有號碼章變成勾
- **號碼章**:左邊 20px 圓章,沒答的寫編號(只數頂層問題,縮排的子問題不編)、答過的填滿打勾。編號在編輯器裡跟 numbered list 走同一個 WeakMap 快取(`getNumberedIndex`,算法換成 `questionNumber`)
- **問題模組**:從第一條問題到卡底,一層平鋪的暖灰底(跟原文格同色),上緣一條線、一列標頭「問題 · n/m 已回答」,列高 36px、列與列之間一條細線。編輯中一張卡只有一個 Slate、沒有容器可包,靠「連續的問題 wrap」用 CSS 拼出來(第一條畫上緣與標頭,每條鋪底色,最後一條補底部內距);預覽直接畫一個 div。兩邊量過逐像素一致
- **標題是固定區塊**:筆記卡與問題集卡的第一個 H1 不給 ⠿ 把手(跟原文區同一個做法,`DraggableBlock` 判 `fixedTitle`)
- **拉線作答**:每條問題右邊 hover 浮出一個小把手,按住拖到白板上的卡放開,那張卡就成為這題的答案。走既有的拉線機制(`useLinkDraft`),只加一個 `onDrop`:有設的話放開時不建一般連線,改交給它 —— 編輯中的卡在 Slate 裡插 card-ref 節點,沒在編輯的卡直接在 markdown 那一行尾巴補 `[[卡片]]`(`questionLinkDraft.ts`)。連線由 wikilink 同步長出來,跟手打一樣。放大編輯沒有白板可拖,把手不動作
- 第六輪留下的 `jumpToCard.ts`(預覽點答過的列跳答案卡)、`useEditorMenus.ts` 照用

驗證:vitest 189 過。瀏覽器實測:預覽與編輯中各拉一次線到不同的卡,markdown 兩條問題都接上 `[[id]]`、號碼章變勾、連線長出來;標題沒有把手;標頭與每列位置進出編輯一致。

`renderElement.tsx` 388 行、`CardView.tsx` 390 行,都貼著上限,下次動它們之前先拆。

### 同日第八輪(問題模組微調)

多米看了實品:行距還是太擠、勾章跟文字貼太近、連錯卡很難再編輯那條問題。

- 列高上下各 11px(約 44px 一列),章 22px、章與文字之間 14px,答案 chip 前再留 8px。選擇器要多疊一層 class,不然 theme-apple 的 `.cardbox-card .cardbox-edit-li` 會把 padding-left 蓋回去
- 預覽裡「點答過的整列跳答案卡」拿掉:只有 chip 本身可點跳卡,點文字照常進編輯,不然連錯卡時點哪裡都在跳
- 連錯卡的修法就是再拉一次線:拉到別張卡會換掉原本的答案(markdown 那行的 `[[…]]` 全部換成新的;編輯中把那條的 card-ref 節點移掉再插新的),不會多接一張

### 同日第九輪(問題模組再調)

- **原文格上緣的拖曳帶加深**:帶子從 0.07 的藕荷加到 0.16,握把 0.35 → 0.6(多米:配色很怪,要就深一點)
- **一題可以接多張卡**:第八輪「再拉一次就換掉」推翻,改回累加;連錯的進編輯刪掉那顆 chip(點問題文字就進編輯,第八輪已經把整列跳卡拿掉)
- **模組底色鋪到卡底**:多米說這是特殊卡片,模組下面不該露白。預覽是 flex,模組 `flex:1` 就鋪滿;編輯中 contenteditable 不能 `min-height:100%`(auto-fit 量它的內容高),改量模組起點寫進 `--qa-top`(`useQaLayout.ts`),外框用漸層在那條線以下鋪色

---

## 2026-10-31 — 白板點陣底改 transform 圖層、卡片每幀最多 mount 兩張

**背景**:多米回報白板「卡卡的」。用他實際的 51 張卡(38 張三格筆記卡)在 Chromium 1920×1080 量:
zoom 0.5 平移 p90 15.9ms、120 幀裡 7 幀超過 20ms;zoom 1.0 與 0.3 都順;打字、拖卡沒事。
Chrome trace 拆開:慢幀一半是 style/layout/paint(最慢 17.6ms),一半是 rAF 裡的 JS(最慢 20.8ms)。
完整數字在 docs/perf-audit-2026-10-31.md。

**找到兩個來源**:
1. 10-30 加的點陣底畫在容器 `background-image`,平移改 `background-position`、縮放改 `background-size`,
   瀏覽器每幀重 paint 整個視口;zoom 0.5 一格 11px、一屏 1.7 萬格。zoom 0.3 以下點陣淡出所以反而順。
   只用 CSS 關掉點陣,p90 直接掉到 9ms。
2. 卡片貼到視口邊才 mount,一張真實卡約 4-5ms(React 90 個節點 + layout + 首次光柵),
   zoom 0.5 一幀常同時進兩三張 → 20ms+ 的尖峰。

**選項評估**:
- 點陣:A1 畫進 2D canvas 用 pattern 鋪 —— 平移順,但縮放時多出 40ms 級尖峰(整張 canvas 每幀重畫 + 合成),放棄。
  A2 獨立 div + `will-change: transform`,平移只動 translate;縮放用 scale() 把圖層一起縮,靜止 200ms 或
  偏離 25% 才用新 zoom 重畫一次 —— 採用。圖層尺寸固定(按 scale 最小 0.75 預留),尺寸跟著 s 變的版本每幀重 layout,已踩過。
- mount:B1 `useDeferredValue(closeIds)` —— 平移的尖峰少了,但縮小時把十幾張卡攢成一次 commit,縮放最慢幀從 61 變 90ms,放棄。
  B2 進入 / 離開緩衝 200/600 → 1000/1600 —— DOM 卡變多,瀏覽器要預先光柵更多中文字,平移 p50 從 5.6 變 10ms,放棄。
  B3 `useFoveaIds` 每幀最多放兩張新卡進 DOM(離視口中心近的先),有剩的 InfiniteCanvas 自己排下一幀 —— 採用。

**結果**(同一套探針,Chromium,DPR 1):zoom 0.5 平移 p90 15.9 → 8-9ms、超過 20ms 的幀 7 → 2;
zoom 1.0 不變;縮放最慢幀維持 30-60ms,那是整層世界在新倍率重畫中文字,DOM 白板的地板,這輪不動。

**代價**:縮放中點陣會跟著圖層略大略小,停下來才回 1px;拉遠時卡片分幾幀陸續出現(180Hz 無感,60Hz 幾十 ms)。

**何時推翻**:桌面版 WebView2 實機若仍覺得卡,下一刀是把 `HIGH_TIER_ZOOM_THRESHOLD` 從 0.4 拉到 0.6
讓中景全走 Canvas 層(體驗取捨,要多米拍板)。

### 同日 C:InfiniteCanvas 不再整包訂閱相機(多米拍板直接做)

**背景**:上面兩刀做完,trace 裡平移期間 rAF 內的 JS 仍平均每幀 2.4ms —— `useCameraStore()` 沒帶 selector,
相機每動一幀整個 InfiniteCanvas 連同 hook 鏈(bounds → rbush → fovea → 子元件 props)全部重跑。

**做法**:
- 新 `useWorldTransform`:世界層的 transform / willChange 由 cameraStore 訂閱直接寫 DOM(`useLayoutEffect` 掛載時先套一次),
  清晰度策略(zoom≈1 取整、動時開 GPU layer、閒置 200ms 關)一字不差搬過去。
- 新 `useCanvasTiers`:視口內 id(rbush)與 DOM tier id(fovea)的計算搬出 render,相機 / placements 變動只排一次 rAF,
  集合沒變就回同一個 ref,setState 同值 React 不 render;每幀最多 mount 兩張的 pending 也在這裡自己排下一幀。
  取代原本的 `useVisibleIds`(刪除)。
- `useFoveaIds` 改名 `computeFoveaIds`(foveaIds.ts):它本來就沒用任何 hook,現在從 rAF 裡呼叫,名字不能再以 use 開頭。
- InfiniteCanvas 只剩 HUD 的 zoom 百分比用 selector 訂閱;右鍵、拖放換算座標改讀 `getState()`。

**結果**(同探針):平移 zoom 0.5 的 JS 從每幀 2.4ms 降到 1.1ms(FunctionCall 總量 284 → 131ms / 120 幀);
縮放來回最慢幀 58-63 → 23-26ms、滾輪縮放最慢 31-38 → 23-30ms(zoom 每幀變,之前每幀整棵樹重 render,現在只有
DotGridLayer 跟 SectionRenderer 自己訂閱的那兩個小元件)。平移 zoom 0.5 的 p90 9-13ms,
剩下的尖峰是卡片 mount 的 layout(UpdateLifecycle 最慢 15.7ms),DOM 白板的地板。

**代價**:世界層 transform 不在 React 的 style 裡,讀 DOM 才看得到;e2e 若有靠 React props 檢查 transform 的要改讀 style。

---

## 2026-11-01 — 手感第一批:縮放量化拿掉、編輯中滾輪放行、中景字級對齊、放手取整

**背景**:多米要把使用手感修到極致。先做一輪手感審查(docs/feel-audit-2026-10-31.md,三十多條、
分三批),第一批是實測到的四個問題加五條小修,多米核准,含動到 canvas/ 的部分。

**做了什麼**:
- `cameraStore` 拿掉 0.01 的 zoom 量化(2026-05-11 加的,當初是為了 canvas 文字量測快取,2026-07-11 M1 之後理由已經不在)。
  副作用是 zoom 0.3 以下每幀 1-3% 的輸入(觸控板 pinch、平滑滾輪)被 snap 退回,又被 useGestures 每幀歸零遺失;
  實測 zoom 0.1 連送 20 個 3% 的事件一動也不動,改完到 0.0548(理論 0.0549)。補一個「100% 磁鐵」:一步跨過 1 就停在 1
  (useWorldTransform 只有 zoom === 1 才走整數平移,字最銳利),從 1 出發的下一步照常離開。`fitCamera` 同步改四位小數清理。
- `useGestures`:滑鼠停在編輯中的卡上轉滾輪,以前一律 `scrollTop += dy` 後 return,自動貼合高度的卡根本捲不動,滾輪就被吃掉
  (實測 zoom 不變);改成外框還有捲動空間才吃,沒有就放給白板縮放 / 平移。捲動區的命中測試從全 document 縮到游標底下那張卡。
- `cardCanvasRenderer`:中景 canvas 的字級還停在 2026-07-07 的 h1 28 / 內文 16 / 內距 32,跨過 zoom 0.4 整張卡換一種長相。
  照 Chromium 量到的 computed style 對齊:h1 16/25.6、h2 15/24、h3 14/22.4、內文 14/22.4、內距 18 22 20、字族同 `--ap-font`、
  子彈 8px 圓點在 (9, 11)、清單文字從 22 起、粗體 600、blockquote 2px 灰條 + 上下 9px;工具列高度一般卡 43、筆記卡 / 問題集卡 31
  (新檔 `cardHeaderH.ts`,CanvasLayer 貼快照的偏移也改用它)。zoom 0.41 的第一幀(canvas 畫)跟 1.5 秒後(DOM)截圖疊起來看不出差別。
- `CardEditor` 拿掉自己接的 Ctrl+Enter:它先清掉 editing 再讓事件冒到 window,appHotkeys 讀不到編輯卡就抓滑鼠底下那張開放大編輯,
  同一個鍵看滑鼠在不在卡上決定結果,中間還閃一幀預覽。現在只有 appHotkeys 一處,滑鼠在哪都是放大編輯。
- 放手取整(新檔 `card/roundPlacements.ts`):拖曳、遠景拖曳、resize、對齊 / 均分、從庫落下、建卡,寫回 store 前 `Math.round`。
  zoom 1 時世界層走整數平移,卡片自己的 left / top 一有 .5,這張卡的字就比旁邊糊。拖曳中間每幀照舊用小數,放手才取整,
  吸附不會一格一格跳;resize 只在真的拉過才取整,免得點一下把手就把舊資料的小數高度當成「改過高度」永久關掉自動貼合。
- 浮動格式列的區塊名稱改中文(文字 / 標題 1 / 項目清單…,跟 slash 選單同一套);選到卡片頂端那幾行時改放到選取下方,不再蓋在頂部工具列上。
- 右鍵選單從游標那個角長出來(`transform-origin`),被邊緣推回來就換成對應的角;卡片工具列按鈕按下去縮 0.92。

**量化拿掉的選項**:A 保留量化、把退回的 factor 累積到下一幀;B 整個拿掉只留浮點清理。選 B:量化的理由已經不在,留著只是多一個會咬人的機制;
tier 門檻 0.4 本來就沒靠量化對齊(0.01 一格照樣跨線)。

**代價**:zoom 不再是漂亮的兩位小數(HUD 四捨五入,看不出來);`cardCanvasRenderer.ts` 396 行貼著上限,下次再動它之前要先把
STYLES / padding / prefix 那組常數拆成 `cardCanvasStyles.ts`。

**驗證**:tsc、eslint、vitest 191 過、smoke e2e 過;Playwright 無頭對 dev server 實測上面每一條(量化、磁鐵、編輯中滾輪、
Ctrl+Enter 滑鼠不在卡上、浮動格式列中文、拖曳後座標是整數、選單原點、同 zoom 的 canvas 幀與 DOM 幀)。

**何時推翻**:100% 磁鐵若讓人覺得滾輪在 100% 附近「卡一下」,改成只在鍵盤 / 縮放鈕的路徑吸,滾輪不吸。

## 2026-11-01 — 手感第二批:鏡頭飛行、滾輪平滑、空白鍵平移、Esc 分層、微移、複製、入場動畫

**背景**:docs/feel-audit-2026-10-31.md 的第二批(A1 / A2 / A3 / A4、B1、C1、D2 / D3 / D4、E1、E5),多米說「做第二批」,含動到 canvas/ 的部分。

**做了什麼**:
- 鏡頭飛行(新檔 `canvas/cameraAnimation.ts`):`animateCameraTo` 用 `--ap-spring` 那組 bezier、zoom 走對數插值、畫面中心底下的世界點走直線,
  時長照距離 240–420ms,`prefers-reduced-motion` 直接到位。九個跳卡入口(搜尋、小地圖點一下、card-ref chip、卡片庫、側欄、標籤庫、
  卡片資訊、AI 對話、分析連結)全部走 `app/canvasNav.ts` 的 `jumpToCard`:置中到「可見白板區」(扣掉側欄與工具列),不是整個視窗;
  搜尋上下鍵預覽 160ms。小地圖拖曳仍即時,拖曳一開始先 cancel 動畫。
- 滾輪平滑(`smoothZoomBy`):一格滾輪以前在下一幀直接套 14% 的跳變,改成「目標 zoom」每幀逼近,時間常數 50ms,150ms 內走完 95%;
  只對一格一格的輸入(`deltaMode ≠ 0` 或 `|deltaY| ≥ 50`),觸控板 / pinch 的連續 delta 照舊每幀直接套。100% 磁鐵套在目標上,
  `cameraStore.crossesUnit` 兩邊共用。使用者一有自己的手勢(滾輪、平移、小地圖拖曳)就 `cancelCameraAnimation()`。
- 鍵盤縮放(`appHotkeys`):Ctrl+= / Ctrl+- 一步 1.25、Ctrl+0 回 100%、Shift+1 整板、Shift+2 選取範圍(沒選取退回整板);
  縮放鈕三顆改走 `zoomAroundCenter` / `zoomTo`(180ms),以可見白板中心為錨,畫面不會往旁邊跑。
- 空白鍵 + 左鍵拖曳平移(`useGestures`):window keydown 記 `spaceHeld`,容器 capture 階段的 pointerdown 接手並 `stopImmediatePropagation`,
  框選、遠景拖卡、卡片拖曳都收不到,壓在卡片上也平移。游標靠 body 的 `.cardbox-space-pan` / `.cardbox-panning`。
- `useCanvasKeyboard` 重寫:Esc 兩層(編輯中 → 退出並把那張卡留在選取;沒編輯 → 清拖線 / 連線選取 / 多選)、Enter 恰好選一張 → 進編輯
  (摺疊的先展開)、方向鍵微移(新檔 `canvas/nudgeSelection.ts`,1px / Shift 22px = 點陣一格,400ms 內合併成一筆 `movePlacements`,
  `useCardDrag` 開拖前先 `flushNudgeHistory`)、Ctrl+D 複製(新檔 `card/duplicateCards.ts`,往右下 +24,不抄 AI 溯源欄位與盧曼編號,
  history 新 kind `addCards`)、Ctrl+A 選視口內。焦點在卡片根節點上時 ← → 仍是「進工具列」(2026-10-31 的鍵盤路),只有 ↑ ↓ 微移;
  焦點在 body(框選後)四個方向都微移。
- 拖曳陰影:CardView 加 `is-dragging`,`theme-apple.css` 補一階陰影,不加 scale(放大 1% 吸附線跟卡邊就差幾 px)。
- 新卡入場(新檔 `card/newCardFlash.ts` + CardView `is-new` + keyframes `cardbox-card-in`,160ms 從 0.96 彈到 1):接了 createCard、
  卡片庫拖進白板、框選拖出生卡、Ctrl+D、群組右鍵新卡、AI 摘要卡。動畫沒跑完卡就 unmount 的話集合 1 秒後自清,之後再 mount 不會再彈。
- 聚焦模式調淡、延遲(`App.css` / `CanvasLayer`):0.28 → 0.55、350ms 後才暗(真的開始寫才暗)、退出 180ms 亮回來;群組 0.4 → 0.6。
  清單上這條寫「多米先說要不要」,多米只說「做第二批」,照建議值做了;不喜歡就把這三個數字改回去。
- ShortcutsSettings / GettingStartedSettings 補新快捷鍵的列。

**選項**:
- 鏡頭動畫放哪:A 塞進 `cameraStore.animateTo`;B 獨立檔 `cameraAnimation.ts`,store 只管狀態。選 B:store 不碰 rAF,測試不用假時鐘;
  飛行與滾輪平滑兩種動態互相取消的邏輯集中一處。
- 滾輪平滑的範圍:A 全部輸入都平滑;B 只對一格一格的輸入。選 B:觸控板本來就是連續的,再平滑一層會覺得「跟不上手」。
- Ctrl+A:A 整板;B 視口內。選 B:5000 張的白板全選整板一個 Delete 就是事故。
- 方向鍵在卡片根節點上:A 四個方向都微移,工具列改別的鍵進;B ← → 留給工具列。選 B:2026-10-31 的鍵盤路才剛定,要改先問多米。

**代價**:新入口不能再直接 `setCamera` / `panToWorld`(測試鉤子 `__cardboxTest.panToWorld` 跟小地圖拖曳例外),得走 `cameraAnimation` 或 `canvasNav`;
`?seed=` 的假 placement 高度(200–360)跟真實內容高度差很多,第一次跳到沒 mount 過的卡,置中會偏(mount 後 fit 了才準),真實資料沒這問題。
`cardCanvasRenderer.ts` 396 行貼著上限的提醒仍在。

**驗證**:tsc、eslint、vitest 191 過、smoke e2e 15 過;`scripts/feel-probes/verify-batch2.mjs` 無頭對 dev server 實測每一條:
搜尋 Enter 第一幀 zoom 0.12(起點 0.1、終點 1)、600ms 後 zoom 1 且卡片中心 (641, 427) 對上可見白板中心 (640, 426);一格滾輪下一幀 0.5229、
250ms 後 0.5809 = 目標;0.93 滾一格停 1、再一格 1.1618;空白鍵在空白處與卡片上拖曳相機各動 (40, 30) / (−50, 20)、卡片沒動、
放開後 class 消失;Esc 兩層、Enter 進編輯;↓ +1、Shift+↓ +22、→ 在卡片根節點上進工具列、在 body 上 +1,一次 Ctrl+Z 回原位;
Ctrl+D 新卡 +24/+24 帶 is-new、選取換新卡、Ctrl+Z 整批消失;Ctrl+A 選到 20 = 視口內 20;拖曳中 is-dragging;右鍵新卡 is-new 400ms 後消失;
進編輯 100ms 時其他卡 opacity 1、700ms 後 0.55、Esc 250ms 內回 1。verify-batch1 重跑也過(磁鐵那項改成等平滑走完再讀)。

**何時推翻**:飛行時長若多米覺得慢,`autoDuration` 的 240–420 縮到 180–320;滾輪平滑若在 180Hz 螢幕上覺得「黏」,時間常數 50 → 35。
聚焦模式三個數字(0.55 / 350ms / 0.6)等多米實際用過再定。

## 2026-11-01 — 手感第三批:觸控板平移、邊緣自動平移、框選即時亮、群組亮框、遠近景三條、筆記卡遠景三格

**背景**:docs/feel-audit-2026-10-31.md 的第三批(A5、A6、B2、C3、C4、C5、D1、D5、D6、F3、G1、G2、G3、3b),清單上寫「各自要先量或先拍板」,
多米說「開第三批」。要量的(A6、G3)寫了幀時間探針量過才定數字;要拍板的(A5 改 Windows 預設行為)做了但附設定可切回,等多米實際用過再說。
含動到 canvas/ 的部分。

**做了什麼**:
- A5 滾輪來源(`useGestures.wheelIsPan`):以前只有 mac 把無修飾鍵的 wheel 當平移,Windows 筆電的精準觸控板雙指一滑是縮放,跟 Windows 上每個 app
  的慣例相反。改成看事件本身:`deltaMode ≠ 0`、或 `deltaX = 0` 且(`wheelDeltaY` 是 120 的倍數、或 `|deltaY| ≥ 50`)= 滑鼠滾輪 → 縮放;其餘 = 觸控板 → 平移;
  pinch(ctrlKey)照舊縮放;mac 不變。平滑滾輪的滑鼠(自由滾動模式)會被當成觸控板,設定頁「快捷鍵」分頁頂上加「滾輪動作:自動 / 一律縮放 / 一律平移」
  (`uiStore.wheelMode`,localStorage `cardbox.wheel.mode`),mac 不顯示。
- B2 邊緣自動平移(新檔 `canvas/edgeAutoPan.ts`):拖卡、遠景拖卡、框選時游標進到可見白板區(扣側欄與工具列)邊緣 28px 內就啟動 rAF 迴圈,越貼邊越快,
  最快每 16ms 推 14px,時間基準不吃螢幕更新率。helper 只管相機,位移補償各自做:`useCardDrag` / `useCanvasTierPointer` 把累積的 panDx 算進
  「從起點算的總位移」,卡片一直在游標底下;`useBoxSelect` 的起點改記世界座標,相機動了框自己跟著長。
- D1 框選邊拖邊亮(`useBoxSelect` 重寫):move 時每幀(rAF 合併)查一次 rbush,集合變了才 `selectionStore.set`;按著 Shift 開始框選 = 跟原本的選取取聯集。
- C3 拖進群組時框框亮(新檔 `section/dropTargetStore.ts`):拖曳每幀算完位置,拿被抓那張卡的中心掃群組(重疊取面積最小),變了才 set;
  `SectionFrame` 只訂閱「是不是我」,outline 換成 `2px solid` 自己的顏色;放開清掉。遠景拖曳同一套。
- C4 多選拖曳也吸附(`useCardDrag`):整組當一個外包框去 `computeSnap`,`others` 排除組員,算出的位移套給全組(每幀只補跟上一幀的差額,
  不再走「相對上一個 pointermove」的累加)。
- C5 群組拖曳改 rAF 合併(`SectionFrame.beginDrag`):只記最新座標,一幀套一次 shiftSection + batchMove,放開前把最後一格套上。
- D5 選中的卡露出四個角把手(App.css):`::after` 掛在四角 resize 熱區上,8px 白底藕荷邊圓點,圓心對準卡角;編輯中、拖曳中不露。
- D6 連線 hover 與右鍵:`g[data-link]:hover` 視覺線加粗 2.2、變藕荷;`g` 接 `onContextMenu` 開三項小選單(新檔 `link/LinkContextMenu.tsx` +
  `linkContextMenuStore.ts`):刪除、反轉方向(history 新 kind `reverseLink`,一筆 Ctrl+Z 轉回來;`[[卡片]]` 引用生的線跟著內文走,反轉停用)、選取兩端的卡。
- F3 摺疊 / 展開高度動畫(新檔 `card/useCollapseAnimation.ts`):只在 collapsed 切換那一下用 Web Animations 從舊高度跑到新高度 200ms,
  不常駐 CSS transition(編輯中 auto-fit 每打一行就改高度,常駐會讓打字跟著晃);動畫期間 overflow hidden 裁掉先 mount 進來的內容。
- G1(`CanvasLayer`):畫 markdown 的上限 0.5 拿掉,zoom ≥ 0.5 還沒 mount 的卡(每幀只放幾張)也畫字,不再「白塊 → 隔幾幀才有字」;
  已有 DOM 的卡本來就 continue 掉,多畫的只有排隊中那幾張。
- G2(`foveaIds`):0.4 那條線加遲滯,進 DOM 層要 ≥ 0.42、離開要 < 0.38,中間維持上一幀的 tier。
- G3(`foveaIds` + `useCanvasTiers`):每幀最多 mount 幾張從固定 2 改成 1–6 自動調。`useCanvasTiers` 在 rAF 裡 setState 之後排一個 `setTimeout(0)`,
  它在這幀的 style / layout / paint 之後才跑,跟 rAF 開始的時間差就是這幀主執行緒的工作量;沒用到半幀就多放一張,超過八成五就少放一張。
  幀長從連續 rAF 的間隔估(60Hz 收斂到 16.7、180Hz 到 5.6),兩種螢幕都是「剛好填滿一幀」。
- 3b 筆記卡遠景三格(新檔 `canvas/cardCanvasNote.ts`):`cardMarkdownParse` 遇到原文區(`data-topoi="source"` 或 summary 是「原文」)吐一個
  `sourceHead` 行,後面的行是原文內容;繪製照 SplitCardBody 的 flex 版位重算:標題帶(工具列到標題格底同一塊色帶 + 底線)、筆記格(padding 10 22 14,可縮)、
  原文格(`flex: 1 0 min(sourcePaneH, 55%)`,標題列 38.8 + 內文 padding 4 22 14,空段落 11.2);收合時「▶ 原文」是筆記最後一條圓角小面板。
  數字是 Chromium 量到的(`scripts/feel-probes/measure-note.mjs`)。`cardCanvasRenderer.ts` 396 行貼著上限,常數、量測、margin 拆到 `cardCanvasStyles.ts`,
  繪製迴圈抽成 `drawLines` / `measureLines` 給三格共用。
- A6 閒置時間(`useWorldTransform.IDLE_MS`):量過,**維持 200**。探針(`perf-probe.mjs`,250 張假卡、關 vsync)把 200 跟 350 各跑兩次:
  每 280ms 一格的滾輪(介於兩個數字之間,200 時每格都付「拿掉 will-change 重光柵 + 掛回去」)p90 分別是 17.5 / 17.1 跟 17.2 / 17.0,
  p50 7.9 / 5.1 跟 5.1 / 4.9,差在樣本雜訊裡;每 400ms 一格、快轉、平移四個情境也都一樣。假卡的重光柵本來就便宜,量不出清單上說的那兩次;
  數字沒差就不付「停手後晚 150ms 才銳利」的代價。多米的機器(180Hz、真卡)若覺得慢轉會頓,再拿同一支探針對真資料量一次。

**選項**:
- A5 怎麼判斷:A 看平台(現狀,Windows 一律縮放);B 看事件(wheelDeltaY 是不是 120 的倍數)。選 B 加設定:判斷會錯的只有平滑滾輪的滑鼠,
  給它一個開關比讓所有 Windows 觸控板使用者的雙指捲動跟系統慣例相反划算。合成事件(e2e / 探針)的 wheelDeltaY 不是 120 的倍數,所以補 `|deltaY| ≥ 50`。
- G3 怎麼量「這幀花了多久」:A 從 rAF 到下一個 rAF(vsync 鎖著,60Hz 永遠量到 16.7,看不出便宜);B rAF 到 `setTimeout(0)`(render 之後的第一個 task)。選 B。
- F3 怎麼動:A 常駐 `transition: height`(編輯中 auto-fit 會晃);B 切換那一下加 class(class 在高度改完之後才加上,transition 接不到);
  C Web Animations 從舊高度跑到新高度。選 C。
- 3b 原文格高度:照 DOM 的 flex 規則算(基底 min(sourcePaneH, 55%),筆記格自然高度放不下就讓原文格長),不另存。
- 幀時間探針:無頭 Chromium 的 rAF 鎖 60Hz,一幀 5ms 跟 15ms 都量成 16.7;關掉 vsync(`--disable-frame-rate-limit --disable-gpu-vsync`)
  幀間隔才是每幀工作量。`?seed=` 超過 300 張會跑背景快照生成,把最慢幀撐到 600ms,量測用 250 張。

**代價**:A5 在 Windows 改了預設行為,多米的滾輪若被判成觸控板(滾一格畫面平移而不是縮放),去設定頁改「一律縮放」;
G3 的預算是全域單例,多視窗 / 多白板時會互相影響(目前只有一張白板);3b 只畫 DOM 預覽版位的樣子,編輯中那張卡本來就是 DOM 不受影響;
`cardMarkdownParse` 的 `LineKind` 多了 `sourceHead`,STYLES 那張表跟著補一筆。

**驗證**:tsc、eslint、vitest 191 過;`scripts/feel-probes/verify-batch3.mjs` 無頭實測:觸控板樣的事件(deltaY 12、deltaX 3)×5 相機移 (−15, −60)、zoom 不變,
一格 100 才縮放;框選拖到一半已選到卡、放開數量相同、Shift 再框一塊是聯集;拖卡貼右緣 400ms 相機 x 往左 281、離開邊緣就停、卡片左緣離游標 43px(抓的點)
;拖進群組時 outline 變 `2px solid` 群組色、放開回 1px;Ctrl+點第二張後整組拖曳、吸附線出現、左緣對到下一排那張;選中的卡四角 `::after` 8px 圓點、
沒選是 none;連線 hover stroke-width 2.2、右鍵三項、反轉後路徑頭尾對調、Ctrl+Z 回來、選兩端 2 張、刪除後 Ctrl+Z 回來;摺疊 80ms 時高度在中間、
300ms 後 46(42 + 邊框);0.5 → 0.39 仍 40 張 DOM、0.37 → 0、回 0.41 仍 0、0.43 → 35;mount 預算平移後在 1–6 之間;筆記卡 0.45(DOM)與 0.36(canvas)
截圖三格位置對得上(`verify-note-tier.mjs`)。第一、二批探針重跑也過。

**同日補(e2e 抓到的真 bug)**:修 note-template 兩條過期測試(10-31 筆記格也成了捲動區,`[data-scroll-region]` 從 1 變 2)時發現
預覽狀態的原文格捲不動:原生 `<details>` 的內容包在 `::details-content` 那層,`.cardbox-source` 上的 `display: flex` 只排得到 summary 跟那層,
`.cardbox-source-body` 的 `flex: 1 / min-height: 0` 沒生效,40 段原文把它撐到 1252px、在卡片裡被裁掉。App.css 加
`.is-split-preview > .cardbox-source[open]::details-content { display: flex; flex-direction: column; flex: 1; min-height: 0 }`,
原文格回到 126px、overflow 1214 可捲(`scripts/feel-probes/measure-source-scroll.mjs`)。編輯中那側是 div 結構,本來就沒事。
`::details-content` 要 Chromium 131+(2024-11),桌面版 WebView2 與 e2e 的 Chromium 都夠新。

**何時推翻**:A5 若多米自己的滾輪被判錯,先看是不是 wheelDeltaY 不是 120 倍數的滑鼠,是的話門檻 `|deltaY| ≥ 50` 降到 30;
G3 若 180Hz 機器上拉遠時卡片填入變慢,預算下限 1 → 2;B2 速度覺得太衝,`MAX_PX` 14 → 10。

## 2026-11-01 — 手感零星四條:拖曳中鎖滾輪、吸附線藕荷實線、小地圖視框扣側欄、沒選取時方向鍵平移

**背景**:docs/feel-audit-2026-10-31.md 沒排進三批的 B3 / C6 / C7 / F4。多米親手驗完第二、三批說「全部 OK,做零星四條」,四條一起做。

**C6 拖曳中鎖住滾輪縮放**:`useGestures.onWheel` 開頭看到 `body.cardbox-dragging` 就 return(preventDefault 已先做)。
`useCardDrag` 與 `useCanvasTierPointer` 拖曳時都掛這個 class,所以近景、遠景拖曳一起鎖。沒鎖的話 flushDrag 用當下 zoom 換算從起點算起的位移,
拖到一半轉一格滾輪卡片就往旁邊漂。群組拖曳(SectionFrame)不掛這個 class,也不鎖,它的位移是相對量、不會漂。

**C7 吸附線換藕荷實線**:`SnapGuides.tsx` 的 `1px dashed #ef4444` 改 `1px solid rgba(139, 90, 113, 0.85)`,它以前是全 app 唯一一處紅色。
第三批探針 `verify-batch3.mjs` 數吸附線的選擇器從 `style*="dashed"` 改成 `style*="rgba(139, 90, 113"`。

**F4 小地圖視框扣側欄與工具列**:`Minimap.tsx` 畫視口框改用 `canvasNav.visibleRect()`(扣左側欄、AI 面板、頂部工具列),
redraw effect 的 deps 加四個面板狀態(開關、寬度),相機沒動、側欄開關時框也要重畫。框一扣側欄,點一下 / 拖曳的「以整個視窗為中心」
就對不上框了(側欄開著時差半個側欄寬),所以點與拖都改成把世界點擺到 `visibleCenterScreen()`;這是 10-31 handoff 寫的「小地圖拖曳例外」
從「用 panToWorld」變成「用 setCamera 直接到位」,仍然不走動畫。

**B3 沒選取時方向鍵平移**:`useCanvasKeyboard` 的方向鍵分支用「有沒有選取」分流:沒選取 → `cameraStore.panBy`,一下 40 螢幕 px,
Shift 一下可見視口(`visibleRect`)的三分之一,方向是「視線往那邊走」所以相機位移是反的;有選取照舊微移。
焦點停在卡片根節點上時 ← → 仍歸 cardKeyboard 進工具列(10-31 的鍵盤路),這條沒動;↑ ↓ 在卡片根節點上沒選取時一樣平移。
快捷鍵表與入門頁各加一行。

**驗證**:tsc、eslint、vitest 191 過、smoke e2e 15 過;`scripts/feel-probes/verify-batch4.mjs` 無頭實測:拖曳中送一格滾輪 zoom 維持 1、
放手位移 = 滑鼠位移(吸附會差幾 px,容差 8);拖到吸附位置時 4 條線全是藕荷實線、沒有紅虛線、放手後 0 條;
→ ↓ 相機各 −40,Shift+← +427(= 1280/3)、Shift+↑ +249(= (800−52)/3),選一張卡後 ↓ 卡片 +1、相機不動;
小地圖(攔 strokeRect 拿框)開側欄後框左緣右移 38.0 = 361 × 框寬/1280、寬同量縮、右緣不動,點小地圖 (120, 80) 飛完框中心剛好 (120, 80)。
verify-batch3 重跑也過(第一次 linkInteractions 紅,是挑 hover 點那段偶爾撞到被卡片蓋住的線,重跑就過,跟這次改動無關)。

**何時推翻**:B3 的 40px 若覺得太小,改 `useCanvasKeyboard.ts` 的 `PAN_STEP`(Figma 是 1 視口的 1/10 左右,也可以考慮改成視口比例);
C7 顏色純口味,想回紅虛線改 `SnapGuides.tsx` 的 `GUIDE` 一行;C6 若有人想「拖著卡同時縮放找位置」(Heptabase 不行、Miro 可以),
要做就得把 flushDrag 改成累積相對位移,不是解鎖滾輪就好。

## 2026-11-01 — 多米六項回饋:空白卡標題帶、選取框貼邊、遠景螢光同色、編輯中鎖滾輪、問題集三格、中文段距

**背景**:多米親手用了手感三批之後的版本,截了六張圖回饋。六項都是看得到的東西,一起做。

**1. 空白卡片 = 新卡片的前兩格(標題帶 + 內文)**。新檔 `card/cardLayout.ts` 把白板卡分成四種版位:`note`(有原文區)、`qa`(有問題)、`titled`(第一行是 H1、沒原文沒問題)、`flat`(其餘)。titled 走筆記卡那套三格版位少掉第三格(`is-split is-split-plain`),預覽同樣是 `SplitCardBody`;遠景 canvas 也畫色帶。
- 判定只看第一行是不是 `# `,所以匯入的、AI 生的卡只要第一行是標題也會套。多米核准這個範圍。
- 第一塊是 H1 的卡,標題一律是固定區塊、沒有 ⠿ 把手(以前只限筆記卡與問題集卡)
- 工具列也收成 31px 的色帶(`[data-titled]`,跟 `[data-note-status]` 同一組規則);`cardHeaderH` 改讀 `cardLayout`

**2. 選取框跟卡片之間的縫**:選取框畫在卡片邊框外面,中間夾著卡片自己那 1px 邊框(新筆記卡是草稿、邊框還是虛線,看起來一格一格)。編輯中與選取時 `outline-offset` 改成 -1px,框往內蓋住邊框。拉線落點那圈 3px 維持外推,那是另一種提示。

**3. 中景黃、拉近變綠**:`cardCanvasRenderer` 把螢光底色寫死成 `#fef3c7`,近景 DOM 查的是 `HIGHLIGHT_BG`、預設綠。`cardMarkdownParse` 的行內 regex 補抓色碼 `[gybpo]`,渲染端查同一張表、同一個預設,五色對齊。

**4. 編輯中的卡上滾輪不再縮放**:推翻同日第一批「捲不動就放給白板」。多米實際用了說打字時滾輪一動整張卡就變大變小。現在滑鼠停在編輯中的卡上,滾輪只捲它,捲到底就不動;移到白板空白處照舊縮放。只改 `useGestures.ts` 那一個分支。

**5. 問題集改三格:標題帶 / 開場 / 問題模組,模組標頭是拖桿**
- 10-31 第七到十二輪用「連續的問題 wrap 靠 CSS 拼成模組」,沒有容器,第三格就沒辦法自己捲、也沒地方掛拖桿。這輪 Slate 加 `question-set` 容器節點(`markdown/types.ts`),跟原文區同一個做法
- **markdown 落地不變**:容器沒有自己的語法。parser 把第一條頂層 `- [?]` 起到卡尾的區塊(原文區除外)收進容器,serializer 把 children 攤平寫回;round-trip 一字不差(`markdown/questionSet.test.ts`)。details 裡的問題行不包容器
- 結構由 `createCardEditor` 的 normalizeNode 維持:頂層問題一律搬進容器(沒有就就地包一個)、容器永遠是最後一塊(原文區除外,排在它後面的區塊搬進去)、容器裡一條問題都不剩就拆掉、容器裡不准再放容器 / 原文區
- 版位直接沿用三格:`is-qa` 時第三格的 wrap 從 `:has(> .cardbox-source)` 換成 `:has(> .cardbox-qa)`,高度共用同一個旋鈕 `metadata.sourcePaneH` / `--cb-source-h`(一張卡只會有一種第三格)。拖桿邏輯從 `SourcePaneHead` 抽成 `usePaneDrag`,問題模組的標頭(`QuestionSetBlock` / `QaHead`)也用它
- 有原文區的卡模組不當第三格,照一般區塊排在筆記格裡(margin 負值橫滿、不捲)
- 刪掉 `useQaLayout.ts`(--qa-top 漸層鋪底)、CardEditor 的 `--qa-stat / --qa-pct`、MarkdownView 的 `qa` 模式與 `renderQa`;標頭的計數現在直接從容器 children 算
- 第三格模式下進編輯卡片會長到「標題 + 開場 + 第三格高度」(跟筆記卡一樣,有第三格就封頂 720)
- **未做**:遠景 canvas 還不畫模組(標頭、底色),問題集卡遠景先畫成標題帶 + 內文,問題行是一般子彈

**6. 中文段距**:白板卡內文行高 1.6 → 1.7,段距 0 → 0.6em(14px 下 8.4px,約半行),卡片字距 -0.005em → 0;標題行高維持 1.6。依據:W3C《中文排版需求》行間建議半字到一字(行高 1.5–2.0),段距網頁常規半行到一行;負字距對中文沒有好處。備案「段距 0 + 首行縮排兩字」多米沒選。
- 段距只留在段與段之間:每一格的第一塊不留上距、最後一塊不留下距(theme-apple.css 一組 `:first-child / :last-child` 規則,預覽與編輯中的 wrap 都點到),不然 `useSplitLayout` / `useEditorAutoFit` 量內容高會少算那截
- 原文格的空段落 margin 改成負的段距:貼進來的原文空行前後各帶一個段距、空行自己再佔一截就太開;負 margin 跟相鄰的正 margin 合併成 0,空行只佔它自己那 0.8 行
- 遠景 canvas 同步:`cardCanvasStyles` 內文行高 23.8、`blockMargins` + `collapseMargins` 模擬 CSS 的 margin 合併(第一塊上距歸零、相鄰取大、負的抵銷),`measureLines` / `drawLines` 改走這套
- 快照版號 s5 → s6

**驗證**:tsc / eslint / vitest 194 全過;瀏覽器(`?seed=6`,用 `import('/src/store/cardStore.ts')` 灌四張測試卡)實測:空白卡預覽與編輯中都是色帶 + 段落;編輯中選取框貼邊;編輯中的卡上送三次滾輪 zoom 不動;問題集卡進編輯 `is-split is-qa`、拖模組標頭 `--cb-source-h` 360 → 455 並寫進 metadata、預覽與編輯標頭位置差 1px 內;遠景 0.39 四張卡都畫出色帶;`cardMarkdownParse` 解出三種螢光色碼。

## 2026-11-01 — UI 統一第一批:卡片右鍵選單、卡片庫頂部、AI 圖示、時光機提示、建卡飛行、邊框分級、小地圖

**背景**:多米截了五張圖說 UI 不像同一個風格(卡片右鍵選單、卡片庫、設定頁、白板右鍵選單)。
原因是兩代樣式並存:5 月的 App.css 是 Heptabase 風(灰框、8px 圓角、emoji 圖示、Tailwind 正色色票),
10-29 改蘋果風只加了 theme-apple 疊加檔,疊到的元件(設定頁、白板選單、工具列)是新樣子,沒疊到的
(卡片右鍵選單、卡片庫頂部、多選選單)還是第一代。修法是照元件修不照畫面修:同一個元件在所有地方一次換掉。
同時處理多米另外五條回饋。

- **卡片右鍵選單 / 多選選單**:emoji 全換成 `card/icons.tsx` 的線條圖示(新增 IconInfo / IconFrame / IconFit /
  IconImage / IconCopy / IconTrash);列高、圖示 16px、快捷鍵膠囊跟白板選單同一組(theme-apple-overlays.css);
  小節標籤不再全大寫小灰字
- **卡片色票換藕荷系**:`CARD_COLORS` 從紅橙黃綠藍紫黑七顆正色換成壓低飽和度、跟主色同調的七顆
  (藕荷 / 赭紅 / 杏黃 / 苔綠 / 青藍 / 紫灰 / 墨)。舊卡存的是色碼不受影響,只是色票上不會再有「選中」的那顆。
  Section 色票(`sectionColors.ts`)這批沒動
- **卡片庫頂部**:「+ Card」改「+ 卡片」,主鈕 / 次鈕跟頂部工具列同款(30 高、8 圓角、藕荷實心 / 灰底),
  四個篩選分頁改成跟左欄「標籤 / 所有卡片」同款的分段切換(theme-apple-chrome.css)
- **AI 圖示統一**:`IconAi` 從星芒改成對話框裡一顆星火,工具列 / 卡片工具列 / 兩個右鍵選單 / 多選工具列 /
  設定頁導覽六處同一顆(都 import 同一個元件,改一處全換)
- **時光機提示**:兩行,第一行卡片標題(`firstLineTitle`,超過一行截尾),第二行「這張卡 n 天沒動過了」;
  整張提示是 button,點了 `jumpToCard` 回那張卡;停 6 秒、寬度上限 320。notice 多帶 `cardId / title`
- **建卡後鏡頭飛過去**:`createCardWithMd` 在 zoom < 0.8 時建完呼叫 `jumpToCard(id, true)`(飛到 zoom 1)。
  多米原本要拿掉工具列的「新卡片」鈕(中景按下去卡不知道加到哪),改成修根因;右鍵建卡在中景同一個問題一起好。
  近景不飛:卡就在游標 / 畫面中央,飛了反而晃
- **拿掉連結數邊框分級**:CardView 的 importanceTier / importanceStyle 刪掉。多米覺得醜,右下角的反向連結角標
  已經在講同一件事。備案「遠景把被連三次以上的卡紙色調深一階」沒做,多米沒選
- **小地圖預設收合**:`collapsedPref ?? true`(10-31 是視窗窄於 700 才預設收)。收合時烤圖 / 視口框 / store 訂閱
  三個 effect 全部不跑,展開那一刻才畫。CLAUDE.md §6 把 minimap 列在空間記憶的解方裡,所以不刪,只收起來

**驗證**:tsc / eslint / vitest 194 全過;瀏覽器 `?seed=6&links=1` 實測:卡片右鍵選單(線條圖示、藕荷色票、Del 膠囊)、
卡片庫頂部(主鈕 / 灰鈕 / 分段切換)、時光機提示帶標題、被連 100+ 次的卡邊框回到 1px、zoom 0.3 建卡後鏡頭飛到 zoom 1
且卡在畫面內並進編輯、zoom 0.3 時右下只剩地圖鈕。

**下一批候選**(多米沒點頭不做):卡片庫的格子本身、AI 側欄、匯入 modal 的按鈕與分頁、Section 色票換同調。

---

## 2026-11-01 — 找路層第 1 期:中景標題固定 12px、內文換灰線

**背景**:多米拿三張截圖(外景色塊、中景、近景)問三層渲染合不合理、幾千張卡時卡片與連線怎麼顯示,完整分析寫在
docs/lod-redesign-2026-11-01.md。中景(zoom 0.42 以下的 canvas 層)把整張卡等比縮小逐行 fillText:zoom 0.3 時標題 16 × 0.3 ≈ 5px,
人讀不到,而多米找卡靠標題跟位置;同時每個 zoom 刻度都在重新光柵所有中文字形,縮放時 30–46ms 的頓點就是它。

**選擇**:地圖的做法。框、底色、三格色帶照 zoom 等比縮(位置與形狀是空間記憶的錨);標題用固定 12px 螢幕字級畫在螢幕座標、
最多兩行、放不下收「…」;內文不畫字,每個視覺行畫一條灰色矩形(標題行深一點厚一點、螢光筆在底下鋪色帶、清單圓點與引言條留著)。
DOM 門檻這一期不動(仍是 0.38 / 0.42 遲滯);第 2 期上移到 0.75 時,DOM 標題在交界處剛好是 16 × 0.75 = 12px。

**實作**:
- 新檔 `canvas/cardCanvasGreek.ts`:灰線模型(設計座標,以 Card 為 key 快取)+ Path2D(建一次,每幀 fill 兩三次)。
  排版規則(行高、margin 合併、縮排、前綴寬)跟 `cardCanvasRenderer.drawLines` 同一套,單元測試鎖「自然高度等於 measureLines」。
- 新檔 `canvas/cardCanvasWayfinding.ts`:標題取第一個有字的行(用解析後的 span 文字,marks 已剝、wikilink 用別名)、逐字斷行
  (`layoutTitleLines`,純函式有測試)、字寬自己一張表;三格分格公式照 `cardCanvasNote.drawCard`,色帶高度取「幾何帶高」與
  「固定標題需要的高度」的大者,標題永遠在帶子裡。部件各自有門檻:卡寬 ≥ 64px 才有標題、一行內文 ≥ 4px 才有灰線、
  卡 ≥ 40 × 24 才有色帶與原文格紙色,再小就只剩 CanvasLayer 的色塊;沒有 0.2 那條硬邊界。
- `CanvasLayer`:`foveaIds.highTierAt(zoom)`(遲滯改成兩邊共用的函式,同一幀 canvas 畫法跟 DOM 有沒有 mount 一定對齊)為 false
  時整層走找路層、不貼快照;為 true 時(DOM 層裡還沒 mount 的卡,G1)維持舊畫法,下一幀變 DOM 才不會跳。
  `?lodold=1` 整層退回舊畫法,量測與並排對照用。
- `cardCanvasStyles`:measure 快取 5000 → 20000;加只查不量的 `measureCached`,灰線模型的寬度全部查 wrapSpans 量過的表,
  第一次進視口不多開 measureText。不畫內文時不呼叫 `layoutCard`:鳥瞰時五十張長卡第一幀原本要逐字量幾十萬次。

**數字**(`scripts/feel-probes/lod-perf.mjs`,seed=400,1280×800,關 vsync,新舊各跑多輪取中位數;舊畫法 = `?lodold=1`):

| 情境 | 舊 p50 / p90 / 最慢(ms) | 新 p50 / p90 / 最慢(ms) |
|---|---|---|
| 平移 zoom 0.3(視口 168 張) | 7.7 / 10.2 / 16 | 5.1 / 7.1 / 11 |
| 平移 zoom 0.2(285 張) | 3.2 / 4.4 / 7.4 | 5.2 / 6.9 / 15.2 |
| 平移 zoom 0.15(400 張) | 2.3 / 3.7 / 5.2 | 3.4 / 4.5 / 5.9 |
| 0.4 ↔ 0.12 來回縮放 | 2 / 4.3 / 31.5,超過 20ms 的幀 21 | 4.2 / 7.3 / 18.4,超過 20ms 的幀 0 |

0.2 與 0.15 變貴,是因為以前那裡什麼都沒畫(字小於 4px 跳過,只剩白塊),現在有標題帶、灰線、原文格;換到的是縮放中再也沒有
30ms 以上的頓點(那是每個刻度重新光柵中文字)。

多米真實資料(50 張、38 張三格筆記卡,`lod-real-perf.mjs` 只讀進瀏覽器記憶體,各跑兩輪):

| 情境 | 舊 p50 / p90 / 最慢(ms) | 新 p50 / p90 / 最慢(ms) |
|---|---|---|
| 平移 zoom 0.3(17 張) | 4.5 / 7.7–9.7 / 35 | 3.2 / 4.5–5.5 / 17 |
| 平移 zoom 0.2 | 3.6 / 5.3 / 12 | 3.4 / 6 / 12 |
| 0.4 ↔ 0.12 來回縮放 | 3.8 / 8 / 86–90,超過 20ms 的幀 16–19 | 4.3 / 7 / 18,超過 20ms 的幀 0 |
| 第一次進視口(灌資料後第一幀) | 260 | 191 |

長卡(3.9 KB、上百行、整段螢光)在舊畫法下縮放時每格 86ms,新畫法 18ms。第一幀的 190ms 是 `layoutCard` 逐字斷行整張卡,
新舊都要付、每張卡只付一次;要再砍得分幀建模型,這期不做。

**代價**:
- 跨 0.4 那條線,標題從 DOM 的 6.4px 跳成 canvas 的 12px、內文從字變灰線;第 2 期門檻上移到 0.75 才接得平。
- 找路層看不到表格 / 圖片 / 程式碼的內容(快照看得到,但那是不可讀的縮圖)。
- 中景的「原文」標題列不畫字,只有帶子。
- `verify-tier.mjs` 的「0.41 第一幀 canvas 對 DOM」比對在 G2 遲滯之後就已經不成立(0.41 從下面上來根本不 mount),這期沒修它。

**何時推翻**:多米在 Windows 實機覺得 12px 中文太細 → `TITLE_PX` 改 13(`TITLE_LINE_H` 跟著 16);覺得灰線太吵 → `GREEK_BAR` 的
alpha 往下調;覺得地圖式標題跟卡片不像同一張 → `?lodold=1` 就是退路,整層拿掉只動 CanvasLayer 的兩個分支。

---

## 2026-11-01 — 找路層第 2 期:DOM 門檻 0.75、連線下沉 canvas、角標、雙擊飛入

**背景**:第 1 期做完多米說「做第 2 期」(docs/lod-redesign-2026-11-01.md)。三件事:0.42–0.75 之間 DOM 卡付了 mount
跟縮放重光柵的錢卻沒有一個字讀得出來;連線永遠是 SVG,5000 張加 8600 條連線拉到鳥瞰,平移一幀 180ms(`lod-perf.mjs`
seed=5000&links=1 實測 p50 184 / p90 332);找路層的卡沒有 DOM,沒有地方可以點進去編輯。

**選擇**:
- 門檻 0.42 → 0.75,遲滯 0.72 / 0.78(`foveaIds.ts`)。14px 中文內文 zoom ≥ 0.8 才讀得順;找路層標題固定 12px = 16 × 0.75,
  交界處兩邊字級一樣。低 zoom 另一組 DOM 上限(FOVEA_DOM_CAP_LOW)拿掉:0.72 以上 4K 一屏塞不到 100 張,碰不到 300。
- 連線幾何抽成 `link/linkGeometry.ts`(端點鎖哪一邊、貝茲控制點;單元測試鎖 path d 字串跟原本一字不差)。
  DOM 層 `LinkRenderer` 照舊 SVG(命中區、右鍵選單、hover 都在);找路層 `LinkRenderer` 一條都不掛,改由
  `canvas/linkCanvas.ts` 在 CanvasLayer 畫卡片之前一次 stroke:視口內卡片碰到的 ∪ 所有 section 的線(跟 SVG 同一套挑法),
  四個控制點的螢幕範圍在視口外就跳過,zoom < 0.12 改畫直線,箭頭小於 3px 不畫;選中 / 聚焦卡連出去的線另一批藕荷色,
  聚焦模式其餘淡成 0.12(對齊 SVG)。拉線中的草稿線不分層,永遠在 SVG。找路層的線不給點、不給 hover:要操作就拉近。
  `useCanvasTiers` 多回傳 `highTier`,InfiniteCanvas 傳給 LinkRenderer;CanvasLayer 多訂 linkStore / linkSelection /
  linkDraft / editingStore 四個 store 排重畫。
- 角標(`canvas/cardCanvasBadges.ts`):右上「問題集 N/M」(優先)或「草稿」、右下「↩ n」,固定 10px,卡片 ≥ 110 × 44 螢幕 px
  才放,標題讓開右上角那顆。questionStats 以 Card 為 key 快取(它每次都切整張 md)。拉線中游標貼近的找路層卡也補畫 3px 藕荷框
  (DOM 卡是 CardView 的 outline)。
- 找路層的卡雙擊(`useCanvasTierPointer`,同卡 400ms 內兩次按下)、或選取後 Enter(`useCanvasKeyboard`,zoom < 0.8 時)都走
  `canvasNav.jumpToCard(id, false)`:飛到 zoom 1 置中再進編輯,跟中景建卡、搜尋跳卡同一條路。

**數字**(`lod-perf.mjs`,1280×800,關 vsync,前 = 改前 SVG 連線 + 門檻 0.42):

| 情境 | 前 p50 / p90 / 最慢(ms) | 後 p50 / p90 / 最慢(ms) |
|---|---|---|
| 5000 張 + 8600 條線,zoom 0.05 整板平移 | 184 / 332 / 414 | 22.5 / 31.5 / 36 |
| 同上 zoom 0.3 平移 | 20.6 / 41 / 90 | 7.5 / 9.3 / 11.7 |
| 同上 zoom 0.2 平移 | 33 / 58 / 171 | 10.5 / 13.2 / 17.5 |
| 同上 zoom 0.15 平移 | 54 / 73 / 241 | 10.4 / 12.5 / 14.5 |
| 同上 0.4 ↔ 0.12 來回縮放 | 35 / 117 / 216,超過 20ms 的幀 31 | 10.9 / 16.9 / 18.3,超過 20ms 的幀 0 |
| 400 張 zoom 0.6 的 DOM 張數 | 69 | 0 |

鳥瞰那一格還有 22ms。同一組 5000 張不加連線再量一次是 p50 8.9 / p90 14.8:色塊(5000 次 fillRect + strokeRect)約 9ms、
8600 條髮絲線約 13ms。設計文件估的 7ms 低估了連線。下一刀兩個方向都便宜:色塊照顏色批成一條 path 一次 fill / 一次 stroke
(鳥瞰時沒有內容,順序無所謂),以及第 4 期的「鳥瞰只畫跨群組的線」;再往上才是第 5 期的 tile 快取。這期不追。

**驗證**:tsc / eslint / vitest 220 全過(新增 linkGeometry 8 條、cardCanvasBadges 5 條);`lod-dblclick.mjs` 雙擊與 Enter
都到 zoom 100% 且 `[data-editing]` 一張;`lod-shots.mjs`(seed=400&links=1)0.6 / 0.3 / 0.1 三張截圖連線在卡片底下、0.1 是直線;
`lod-real-shots.mjs` 0.7 / 0.8 多米真資料對照交界處;`verify-batch3.mjs` 的 G1–G3 門檻數字跟著改(0.9 / 0.75 / 0.70 / 0.76 / 0.8)。

**代價**:
- 0.72–0.78 之間(以前是 DOM)的卡沒有 hover 工具列、resize 把手、拖線 handle;拖卡、選取、Alt 拉線、雙擊進編輯都在。
- 找路層的連線不能點、不能右鍵;選中一條線再縮遠,它還是藕荷色,但按 Delete 刪的是它(linkSelection 沒清)。
- `perf-links.spec.ts` 的 zoom 0.05 情境 `[data-link]` 數會變 0(它只印不斷言)。
- 快照管線現在只服務 0.72–0.8 之間還沒 mount 的卡,幾乎是死重量;第 3 期刪。

**何時推翻**:多米覺得 0.72–0.78 之間少了 hover 工具列不順手 → 把 `HIGH_TIER_EXIT_ZOOM` / `ENTER` 降回 0.6 / 0.66,
標題 12px 會跟 DOM 的 9.6–10.6px 差一截,要一起把 `TITLE_PX` 想清楚;鳥瞰連線太吵 → 第 4 期的「只畫跨群組」做成設定。

---

## 2026-11-01 — 找路層收尾:交界處標題對齊 DOM、兩支探針跟上門檻、鳥瞰色塊批次實測變慢退回

**背景**:第 2 期 handoff 留下四件小事,多米說「讀 handoff,繼續往下做」。

**交界處標題**:zoom 0.72–0.78 之間同一張卡,canvas 標題比 DOM 的 h1 高 21–22px、左 7px(多米真資料 6 張卡,新探針
`lod-seam.mjs` 量)。兩個原因:內距被夾在 padT 4–8 / padL 6–10,0.75 的幾何值是 24.75 / 16.5;標題用 textBaseline 'top'
貼著行框頂畫,DOM 的字在行框裡還有半行距。改法(`cardCanvasWayfinding.ts`):
- 內距跟著幾何版位走,只留下限 4 / 6。上限拿掉:找路層只在 zoom < 0.78 出現,幾何值最大 47.6(一般卡的 padT),碰不到
- 行高與字重照 h1:`TITLE_LINE_H = TITLE_PX × 25.6 / 16 = 19.2`、700。`TITLE_PX` 改 13 時行高自動跟著算
- 基線照 CSS 排一行字的算法:半行距 + 主字型 ascent(`measureText` 的 fontBoundingBox,DOM 的 line box 也是用主字型的度量),
  畫 textBaseline 'alphabetic'。換平台字型時兩邊用同一份度量,理論上一樣對得上(Mac 沒實測)
- 摺疊卡的標題改置中:DOM 的 `.cardbox-card-collapsed-title` 是 text-align: center,以前 canvas 靠左,交界處會從中間跳到左邊

`lod-seam.mjs` 的量法:遲滯讓同一個 zoom 兩種畫法都拍得到(從 0.6 上來是 canvas、從 0.9 下來是 DOM),相機一樣,卡片在螢幕上
的位置完全一樣;逐卡比標題的墨水框(max(r, g, b) < 110 的像素)。改後 0.73 / 0.75 / 0.77 三個倍率、6 張卡的左緣、字頂、字底
全部在 1px 內。拉遠的副作用:中景(0.3–0.6)標題跟著幾何往下移到色帶中段,色帶比以前高幾 px(0.45 時約 6px),兩行標題的
行距從 15 變 19.2。截圖目視 0.6 / 0.45 / 0.3 / 0.15 都正常。

**探針**:門檻上移到 0.78 之後,`verify-batch3.mjs` 在 0.5 / 0.6 測的兩項其實已經失效:
- boxSelectLive:0.5 沒有 DOM 卡,數 `.is-lifted` 永遠 0。改成 DOM 層(0.85)與找路層(0.5)各測一次,找路層讀 selectionStore;
  起手點除了 elementFromPoint 是 canvas,還要避開卡片的螢幕矩形(找路層的卡沒有 DOM,按下去會變拖卡)
- linkInteractions:0.6 沒有 SVG 線,回 `found: false` 又不帶 ok,整項被靜默跳過,第 2 期提交時沒有人發現。改在 0.85 測,
  找不到算失敗;「選取兩端」改讀 store,另一端的卡可能在視口外沒 mount
- `verify-tier.mjs` 的「從 0.3 上來停在 0.41、第一幀 canvas」改成 G1 情境:遠處停好再跳到 0.8,第一幀排隊中的卡由 canvas 畫

verify-batch3 十二項全過;verify-tier 第一幀 DOM 2 / canvas 13,穩定後 DOM 14 / canvas 1。

**鳥瞰色塊批次:做了、量了、退回**。第 2 期估「5000 次 fillRect + strokeRect 約 9ms」,建議照顏色收成一條 path。實作後交錯
A/B(seed=5000、zoom 0.05 平移、無連線,改前改後輪流跑兩回、每回 3 輪):

| 畫法 | p50 / p90(ms) |
|---|---|
| 改前:每張 fillRect + strokeRect | 7.1–7.8 / 10.2–10.8 |
| 批次:每色一條 path fill、外框一條 path stroke | 10.4–10.7 / 14.2–15.4 |

每幀慢 3ms。CPU profile(新探針 `lod-profile.mjs`,CDP Profiler 錄 148 幀)說明了原因:fillRect + strokeRect 在 JS 端每幀合計只有 0.4ms,光柵在 native 那邊;
一條塞了幾千個矩形的 path,Skia 光柵起來比幾千個獨立的 rect 貴。第 2 期估的 9ms 是整幀的時間,色塊只佔其中一小塊。

同一份 profile 裡每幀的大項(無連線,p50 約 7.8ms):native(光柵、合成)3.2ms;React dev 模式的 JSX 與屬性 diff 1.7ms
(鳥瞰平移時板子邊緣的卡一直進出視口,可見集合每幀都變,InfiniteCanvas / LinkRenderer / Minimap 每幀 render;正式版少掉
dev 那份開銷);CanvasLayer 迴圈 1.3ms(noteStatus 用 md 字串查表佔 0.4ms);recompute 的排序 0.5ms。

加連線(8600 條,p50 約 20ms)多出來的:native 8.5ms(8600 條 0.6px 髮絲線的軟體光柵),JS 3ms(每幀對每條線重算
`resolveNodeBox` + `linkCurve`)。無頭 Chromium 是軟體光柵;多米的 WebView2 有 GPU,光柵不在主執行緒,所以鳥瞰的無頭數字偏悲觀。

**下一刀的候選**(都沒做,等多米):
- 連線世界座標幾何快取:平移、縮放時 placements / sections / links 的 ref 都沒變,每條線的貝茲曲線記住就好,ref 換掉才重算。
  5000 張 + 8600 條時 JS 端每幀省 2–3ms;拖卡時每幀照樣重算,不會比現在慢
- 第 4 期「鳥瞰只畫跨群組連線」:光柵那 8.5ms 只有少畫線才省得掉

**何時推翻**:多米覺得中景標題太低、色帶太厚 → `padT` 加回上限(例如 `Math.min(幾何值, 12)`),交界處會差回幾 px;
Windows DPR 1 覺得 12px / 700 太粗或太細 → 只改 `TITLE_PX` 或 `STYLES.h1.weight`,行高跟著算。

---

## 2026-11-01 — 找路層第 3 期:刪掉快照管線、卡片加 contain、拿掉沒用的 OS 截圖指令

**背景**:多米說「做第 3 期」。推翻 2026-05-11 起的快照持久化(Plan A,「snap 預設長存」,寫在 cardSnapshotCache 檔頭)
以及 2026-07-02 / 07-06 為它一路加上的閘門。第 2 期之後,快照只服務 0.72–0.8 之間還沒 mount 的卡。

**刪了什麼**(三個 commit,各自可以單獨 revert:a08faf4 管線、8177464 contain、8061854 Rust):
- 前端七支共 904 行:cardSnapshotCache、snapshotScheduler、snapshotPolicy、snapshotProgressStore、SnapshotPreloader、
  useCardSnapshot、fsSnapshots;依賴 modern-screenshot
- StorageAdapter 的 6 個快照方法(fs 與記憶體兩版);App 開機的快照 HUD seed、孤兒 GC、1.5GB 磁碟上限
- 拖曳 / resize / 卡片選單 / 標籤選單的「暫停烤圖」旗標;CardView 每張卡的相機訂閱(只為了判斷 zoom < 0.8 能不能烤)
- HUD 的 `snap: on/off` 與「預覽快取」進度條。draw ms 留著,搬到 `canvas/canvasDrawStats.ts`
- Rust 的 `capture_card_region`(xcap 抓螢幕再裁切)與 xcap / image 兩個 crate:git log -S 查得到它在 src/ 從來沒被呼叫過

**留下的**:html-to-image,`persistence/export.ts` 的 PNG / PDF 匯出在用。設計文件原本寫兩個依賴都刪,那裡寫錯了。

**開機清理**:桌面版開機後背景呼叫 `fsAdapter.removeLegacySnapshots()`,`cardbox/snapshots/` 存在就整個刪。路徑運算式跟舊
clearAll 刪同一個資料夾時一模一樣;`fsAdapterMigration.test.ts` 用記憶體 fs 鎖住只動 snapshots/,卡片、index.json、backups/
都不碰。多米的 ~/Topoi/cardbox 沒有這個資料夾(50 張沒到 300 張的烤圖門檻,從沒烤過),對他是空動作。

**contain**:`.cardbox-card` 加 `contain: layout paint style`。設計文件說「當初為了快照拿掉的」,查 git 歷史,卡片從來沒有
contain,當年因為快照拿掉的是 content-visibility(App.css 的舊註解)。content-visibility 不加回:視口外的卡根本沒 mount,
它省不到東西。風險逐項看過:卡片本來就 overflow: hidden,內容的裁切範圍不變;會浮出卡片的選單(BubbleMenu、SlashMenu、
CardRefMenu、BlockActionMenu、DragGhost)都 portal 到 body;卡片自己的陰影與外框不在 paint containment 的裁切範圍內。

**數字**:
- `perf-probe.mjs` seed=400(無頭、關 vsync),改前三輪、改後兩輪,滾輪縮放情境超過 20ms 的幀數與最慢一幀:

| 情境 | 改前 | 改後 |
|---|---|---|
| slowWheel | 43–54 幀,最慢 32–44ms | 0 幀,18.7ms |
| midWheel | 38–43 幀,32–38ms | 0 幀,18.6ms |
| fastWheel | 6–9 幀,31–34ms | 0 幀,18.6ms |

  pan 0.5 / 0.7 兩組改前改後差不多(p50 3–4ms)。改前縮放經過 0.8 時,每張 DOM 卡的相機訂閱跨門檻 re-render,
  useCardSnapshot 開始排隊烤圖。
- `e2e/perf-typing-profile.spec.ts`(10000 張、正式版、60Hz vsync)兩輪:改前 p95 17.6 / 17.6、最慢 20.1 / 21.2;
  改後 p95 17.7 / 17.8、最慢 20.2 / 25.0。vsync 鎖在 16.7,只看得出退步;p95 在雜訊內,驗收「打字 p95 不退步」過。

**驗證**:tsc -b / eslint . / vitest 222(新增 removeLegacySnapshots 兩條)/ cargo check 全過;verify-batch3 十二項、
verify-tier、lod-dblclick、lod-seam(交界處仍在 1px 內)。e2e 跑 smoke / ime / undo / note-template / card-autofit /
card-manual-height 共 25 條,3 條紅;同樣 3 條在改動前的 18ab08d 上也紅,拿掉 contain 也紅,跟這次無關:
- card-autofit-no-scrollbar、card-manual-height:右鍵新卡打字,斷言卡片長高 200px 以上、編輯器 overflow 變 auto。
  新卡從 11-01 起套三格筆記模板、筆記格自己捲動,這兩條的斷言過期了
- smoke「Minimap 在內容超出視口時出現」:小地圖 11-01 起預設收合

**代價**:
- 桌面版 300 張以上時,DOM 層裡排隊中還沒 mount 的卡(G1)以前可能直接貼磁碟上的快照,現在一律 canvas 即時畫字(drawCard)。
  每張卡第一次進視口付一次 layoutCard 斷行,之後走快取
- 0.72–0.8 那一小段的 G1 卡,不再有「跟 DOM 一模一樣」的點陣圖

**何時推翻**:幾千張卡的桌面版在 0.8–1.0 快速平移明顯掉幀 → 先看 G3 mount 預算與 drawCard 的快取,不要回頭撿快照;
真的需要縮圖,做結構層的 tile 快取(設計文件第 5 期)。

---

## 2026-11-01 — 找路層連線的世界座標幾何快取

**背景**:第 3 期收尾的 profile 看到,鳥瞰 5000 張 + 8600 條線平移時,drawLinks 每幀對每條線重算 resolveNodeBox +
linkCurve(每條配置 5 個小物件);平移、縮放時這些世界座標根本沒變。多米說「做連線快取」。

**選擇**:新檔 `canvas/linkCurveCache.ts`(b985a3c),每條線記住貝茲曲線、四點外框、箭頭角度,以及它是對著哪一份
placements / sections Map、哪兩個端點物件驗過的。
- 三個 store 都是不可變更新(改一張卡就換新的 placement 物件與新的 Map),所以用 ref 判斷失效:Map 同一份直接命中;
  Map 換了就比兩端物件,端點沒換照用,拖一張卡只重算連到它的線;links 換了(新增、刪除、反轉)整包清
- 每筆各自記「對哪一份 Map 驗過」,不用全域的「這幀跟上一幀同一份」旗標:那樣的話,Map 換掉那幾幀剛好在視口外沒被查到的線,
  平移回來會拿到舊幾何。單元測試有一條專門鎖這個
- 同一幀的去重也搬進快取:條目帶這一幀的戳記。以前一條線要做 seen.has / seen.add / links.get / 查快取四五次字串查表,現在一次
- 只給 canvas 找路層用。SVG 那層(LinkRenderer)照舊:看得到的線少,也不是每幀重算

**數字**(`lod-profile.mjs`,seed=5000&links=1,zoom 0.05 平移 148 幀,單位 ms/幀):連線相關 JS 3.15 → 2.19
(resolveNodeBox + rectBoundary + bezierBetween 原本 1.29,現在只在失效時才算),GC 0.14 → 0.07。

交錯 A/B(同一個 dev server,改前改後輪流兩回、每回 3 輪)的整幀 p50:zoom 0.05 改前 21.5–23.0、改後 20.8–23.0;
zoom 0.3 改前 6.4–7.2、改後 6.3–6.8,都在雜訊內。無頭 Chromium 的軟體光柵每幀 11–12ms,省下的 1ms JS 被蓋過;
桌面版 WebView2 的光柵在 GPU,主執行緒上 JS 的佔比比較大,省下的才看得出來,這點沒有實測。

**驗證**:tsc -b / eslint / vitest 230(新增 linkCurveCache 8 條)/ verify-batch3 ALL OK;找路層 zoom 0.5 用 store 移動、
摺疊一張連了 242 條線的卡,截圖看線跟著走;`lod-shots.mjs` 0.5 / 0.3 / 0.2 / 0.15 連線正常。

**代價**:模組級快取,條目數最多等於連線數(8600 條約 2–3 MB);links 一換整包清,下一幀重算看得到的線。

**何時推翻**:要是哪天 store 改成就地修改 placement / section 物件,ref 失效的前提就不成立(spatialIndex 也會一起壞),
那時快取要改成比座標值。


---

## 2026-11-01 — 找路層第 4 期:結構層地標、只畫跨群組連線、懸停標題

**背景**:第 3 期之後,卡片在螢幕上窄於 64px(480 寬的卡約 zoom 0.133 以下)就只剩色塊,鳥瞰時認不出哪塊是哪張;
連線幾千條全畫,群組內部的線把跨領域的線淹掉。設計文件第 4 期的三樣,開工前多米答了三題:地標「連入最多 30 張」、
跨群組線「淡藕荷」、「只畫跨群組」不做成設定。

**選擇**:
- 地標(`canvas/landmarks.ts`):候選是視口內、自己沒畫標題(螢幕寬 < TITLE_MIN_CARD_W)、連入數 > 0 的卡。名次照
  linkStore 的 inboundCountByCardId 排(同票照 id,平移時不跳),linkStore 換 Map 才重排。照名次貪婪擺放,
  標籤以卡片中心為中心,跟已放的相交(含 4px 間隙)就跳過,放滿 30 張停。只看視口內,所以拉近某一區時地標換成那一區最常被連的卡。
  標籤是白底圓角、12px 700 字、一行放不下加「…」(最寬 160px),疊在選取框與落點框之上
- 跨群組連線(`canvas/cardGroupCache.ts` + linkCanvas):結構層(zoom < STRUCTURE_BELOW_ZOOM = 64 / 480)兩端在同一個群組的線不畫。
  歸屬看卡片中心點,重疊取面積小的,端點本身是群組就屬於自己;散卡之間的線不算內部(散卡的位置不代表相關)。
  剩下的線改 `rgba(139, 90, 113, 0.5)`。選取中或懸停的卡例外,它的線全部畫出來並用主色強調(focus + context)。
  歸屬快取跟 linkCurveCache 同一招:每張卡記「對哪個 placement 物件、哪份 sections Map 算過」
- 懸停標題(`HoverTitle.tsx` + `hoverTitleStore.ts`):useCanvasTierPointer 原本就有 rAF 節流的命中查詢,命中的卡螢幕寬
  < 64px 時把 id 與游標位置寫進 store,小 DOM 跟著游標。相機一動就拿上一個游標位置重查,滾輪拉近到卡片有自己的標題時提示自己收掉;
  拖曳、拉線中、離開白板都收掉。`?lodold=1` 不顯示

**數字**(`lod-profile.mjs`,seed=5000&links=1,zoom 0.05 平移 148 幀,交錯 A/B 兩回,單位 ms/幀):
- 地標:CanvasLayer draw self 0.34–0.49 → 0.46–0.51(收候選),pickLandmarks 0.17–0.18
- 連線:第一版每條線都查 hover / 選取兩個 Set,linkCanvas 的 visit 回呼 0.31–0.38 → 0.73;改成「有群組或有焦點才判斷」後 0.27–0.32,跟改前一樣
- 整幀 p50 改前 15.3–16.7、改後 16.5–19.1,無頭軟體光柵 10–11ms 蓋過,在雜訊內

**驗證**:tsc -b / eslint / vitest 238(新增 landmarks + cardGroupCache 8 條);新探針 `scripts/feel-probes/lod-landmarks.mjs`
seed(2000 張 + 兩個補上的群組,zoom 0.05)與多米真資料(50 張、3 群組,zoom 0.1)各拍一張,標籤無重疊;懸停在卡上顯示標題、
游標不動拉近到 0.5 後消失、移到頂部列後消失。verify-batch3 ALL OK、lod-dblclick ok;e2e smoke / batch-a / c / d / perf-links 29 條全綠。

**沒做**:設計文件說選取或懸停時「鄰居標題」也畫出來,這次只畫連線;12px 標籤在 Windows DPR 1 的清晰度多米還沒實機看。

**代價**:模組級快取兩份(名次 Map、卡片歸屬,條目數最多等於卡片數);結構層看不到群組內部的連線,要看就拉近到找路層或選取那張卡。

**何時推翻**:多米在鳥瞰時常常需要看群組內部的線 → 改成設定(設計文件原本的選項);地標標籤擋到想點的色塊 → 縮成只在靜止時畫,或把 N 調小。

---

## 2026-11-01 — 多米實機看第 4 期後的七項回饋

**背景**:多米開桌面版看完第 4 期,回報七件事;其中幾件之前說過但沒改到。

**選擇**:
- **卡片上的滾輪不縮放**(useGestures):以前只有「編輯中」的卡吃掉滾輪,預覽卡捲不動就縮放白板。改成游標在任何 DOM 卡上都不縮放。
  觸控板雙指(wheelIsPan)照舊平移,卡片排得密的地方才移得動畫布;Ctrl / ⌘ + 滾輪與 pinch 照舊縮放,當明確的逃生口。
  canvas 層的色塊(沒有 DOM)不算卡片,鳥瞰時照樣縮放。推翻同日「非編輯卡穿透給縮放」
- **完成卡左側深色條拿掉**:推翻 2026-09-12。完成與草稿的區別只剩草稿那一邊(虛線框、紙色、「草稿」字)
- **草稿卡虛線框不透明**:原本 `--ap-border-strong`(24% 半透明),虛線缺口又透紙色,邊緣看起來是一圈透明框。
  改 `color-mix(in srgb, var(--ap-text-3) 65%, white)`,canvas 的 DRAFT_BORDER 跟著改成同一個色
- **群組選單三種卡**:SectionContextMenu 自己寫了一份舊的建卡(240×140、沒有飛行),改呼叫 createCardWithMd,選項跟白板空白處一樣。
  「刪除群組」從 inline 紅字改成 `.cardbox-canvas-menu-item.danger`,hover 紅底白字(以前吃到通用 hover 的藕荷底,紅字看不清)
- **問題集前兩格對齊新卡片**:不是設計差異,是 bug。App.css 舊版問題集區段刪掉時留下一行
  `.cardbox-card .cardbox-card-body.cardbox-card-editor.is-qa,`,接上了下一條「工具列色帶」規則,整個問題集編輯器被塗成標題帶色、多了 4px 10px 內距
- **地標每張卡都是候選**(推翻同日「連入最多 30 張」):多米看了問「為什麼有些卡沒有標題」。連入數只決定誰先放,沒連入的排後面(id 雜湊排序,平移不跳);
  不設上限,擠不下才讓位。中間撞了改試卡片正上方、正下方(地圖標地名的多錨點),多米真資料 zoom 0.1 時五十張全都掛得上。
  候選變成幾千張,重疊檢查改用 64px 網格,不再跟每個已放的標籤逐一比
- **標籤分行**:地標最多兩行、一行約 9 個字;懸停提示 maxWidth 220、自動換行

**代價**:鳥瞰幾千張時標籤會鋪滿畫面(seed 2000 張 zoom 0.05 約一百五十個);標籤放在卡片上方或下方時,要看位置才知道是哪張卡的。

**何時推翻**:標籤太滿蓋住色塊 → 加回上限,或只在靜止時畫;多米認錯標籤對應的卡 → 拿掉上下兩個替代位置。

---

## 2026-11-01 — UIUX 線:外觀代號、深色模式、對比主題、三格卡高度

**背景**:Windows UIUX 第四次審查(外觀一致性)之後,多米逐條拍板,接著回報「點了卡片一直抖」與「區塊二、三是分開的」。
細節與量測在 `.uiux-win/審查紀錄.md` 第四次審查的修正紀錄;這裡只記下次別再爭的結論。

**選擇**:
- **介面字級五階 11 / 12 / 13 / 15 / 20**(`--fs-*`)。卡片裡使用者寫的字不走這套,那一行標「例外:卡片內容」。`npm run lint:tokens` 擋寫死色碼與 px 字級
- **淡灰 `--ap-text-3` 只給不用讀的**(箭頭、停用、提示字);要讀的字用 `--ap-text-2`
- **Windows 中文固定微軟正黑體**:CSS 的 `--ap-font` 與 canvas 字型清單都拿掉 Noto Sans TC,兩邊斷行才對得上
- **對話框背景只暗不模糊**:backdrop-filter 每幀重新模糊整片白板,打開設定最長一幀 33ms;拿掉後 17ms
- **拉遠後每張卡只有一個底色**:找路層不畫色帶、原文格紙色、原文標題列
- **深色模式預設跟隨系統**,設定 → 外觀可手動選(`themeStore`)。藕荷在深色下拆三個代號(底 `--cb-accent`、滑過 `--cb-accent-hover`、字 `--cb-accent-text`),紅色拆出 `--ap-danger-fill`:深底白字要暗的藕荷、藕荷字要亮的,同一個色做不到。canvas 讀不到 CSS 變數,色票另放 `canvasPalette.ts`,改代號要兩邊一起改
- **對比主題**:選中狀態改 Highlight / HighlightText,浮層與徽章補系統色邊框,canvas 在 forced-colors 下改用系統色、淡染不畫(`theme-forced-colors.css`)
- **筆記格永遠預留捲軸位置**(`scrollbar-gutter: stable`):Windows 傳統捲軸出現 / 消失會改字寬,跟 auto-fit 互相觸發,卡高無限來回跳
- **三格卡:卡高 = 標題 + 筆記格 + 原文格**,兩格各有自己的高。拉中間那條改筆記格(`metadata.notesPaneH`)、拉下緣改原文格(`sourcePaneH`);筆記格沒拖過照內容高、最多 480 再自己捲;拿掉 55% 上限與整張 720 封頂。放大編輯沒有卡高可長,中間拖桿維持「移動分界」。`notesPaneH` 放 CardMetadata 的 index signature 擴充欄,沒動 cardStore 型別
- **強調色**:互動狀態(勾選、選取框、焦點框、主要按鈕)跟 Windows 系統強調色,藕荷留給 logo、插畫、卡片色票、標題帶。還沒做
- **版本紀錄**:每張卡被改時把舊版存成 markdown 放資料夾的 `.versions/`,每張最多 20 版,從「卡片資訊」看舊版、還原。還沒做,細節動手前先給多米看計畫

**代價**:深色下插畫(webp)還是淺色底;筆記格少一個細捲軸寬,DOM 與 canvas 交界處可能差一個斷行;
對比主題之間切換(水色 → 夜空)canvas 色票要重開視窗才換;Windows 實機的四組對比主題還沒人看過。

**何時推翻**:多米覺得預留的捲軸空位太醜 → 改成筆記格固定 overflow-y: scroll 或在 auto-fit 加遲滯;
五階字級在「文字大小 150%」下讀不清 → 字級改 rem 跟系統放大。

---

## 2026-11-01 — 卡片版本紀錄:改之前的樣子存進 .versions/,10 分鐘一版、每張 20 版

**背景**:多米選了「每張卡保留舊版」。編輯中每 5 秒 checkpoint 一次,換色、拖格子高度也整檔重寫卡片檔,
每寫一次存一版的話 20 版兩分鐘就洗光。計畫(`.vibe/計畫-版本紀錄.md`)的四題多米都照推薦。

**選擇**:
- `persistence/cardVersions.ts`:`fsAdapter.saveCards` 覆寫 `cards/<id>.md` 前,md 真的變了、且距上一版超過 10 分鐘,
  才把「上一次寫進磁碟的卡」存成 `cardbox/.versions/<id>/<毫秒>.md`(跟卡片檔同格式,記事本讀得懂)。
  上一版時間沒在記憶體裡就讀資料夾,app 重開節流照樣接得上。每張最多 20 版,多的刪最舊
- 還原前、刪卡前不看 10 分鐘,一定存。刪掉的卡的版本資料夾留 30 天(以最新一版的時間算),開機時清;
  有卡讀失敗或一張都沒讀到時不清(讀不到的卡會被當成已刪除,9-04 事故同類)
- 存版失敗只 console.warn,不擋卡片檔寫入:卡片檔才是真相
- 備份 .zip 不帶版本;雲端同步資料夾不另外處理,`.versions/` 跟著同步
- UI:卡片資訊多一列「⟲ 版本紀錄 (N)」,開對話框:左邊清單(這一版最後修改的時間、比現在多 / 少幾字、第一行),
  右邊唯讀預覽(MarkdownView 加 inert,勾選框不能真的去改卡),「還原這一版」走 `setMd` 歷史動作,Ctrl+Z 也能退回。只有桌面版
- fs 注入,測試用記憶體假檔(7 條);fsAdapter 只加呼叫點,也避開兩檔互相 import

**代價**:只存 md,顏色、標籤、位置不在版本裡;沒有兩版比對畫面;已刪除的卡沒有 UI,要救得去資料夾拿檔。
fsAdapter.ts 到 392 行,下次動它要先拆(候選:loadIndex / 升級檢查那段拆成 indexFile.ts)。

**何時推翻**:多米常常想回到 10 分鐘內的狀態 → 間隔調小;資料夾在雲端同步下太大 → 版本改放本機 app 資料夾。

---

## 2026-11-01 — 互動色跟 Windows 強調色,藕荷留給品牌與卡片

**背景**:第一次 Windows UIUX 審查第 17 條:互動狀態該交還系統強調色。多米選「互動跟 Windows、藕荷留給 logo、插畫、卡片色票、標題帶」,
計畫(`.vibe/計畫-強調色.md`)四題照推薦:設定頁可選回藕荷、用 `windows` crate 的 UISettings、卡片裡的東西留藕荷、准動 src/canvas 的四個呼叫點。

**選擇**:
- **代號拆兩組**:`--cb-accent*` 留品牌與卡片裡的東西(47 處);新增 `--ap-accent*` 七個給互動(139 處 CSS + CardView / SectionFrame 的選取與落點框、LinkRenderer 選中連線、SectionEditor 按鈕)。
  `--ap-accent*` 在 `:root` 寫成 `var(--cb-accent*)` 別名,讀不到系統色時就是藕荷,深色主題也自動跟著換。多一個 `--ap-accent-on`:系統色在深色下是亮的,底上要黑字
- **讀色**:`src-tauri/src/accent.rs` 的 `system_accent` command,用 WinRT UISettings 拿強調色與淺 / 深各三階;mac / Linux 回 None。
  Cargo.toml 加 `windows = 0.61`(features UI、UI_ViewManagement),tauri 本來就傳遞依賴同版,沒有新下載
- **配色**(`src/app/accentColor.ts`,照 WinUI):淺色主題底深 1、字深 2、淡底字深 3、底上白字;深色主題底淺 2、字淺 3、底上黑字。
  按鈕字對底、字對面板底都要 ≥ 4.5:1,不過關那個主題退回藕荷(有人選亮黃)
- **套色**(`src/app/accentStore.ts`):開機讀一次、視窗拿回焦點再讀一次;寫成 `<html>` 行內變數。設定 → 外觀「強調色:跟隨 Windows / 藕荷」,只在讀得到系統色時出現
- **canvas**:`canvasPalette.selectColor()` 給選取外框、滑過外框、選中連線(含箭頭)、小地圖視框;深色取字那一階(亮)。對比主題一律 Highlight。CanvasLayer 訂 accentStore 重畫

**代價**:卡片裡的勾選框、連結、卡片引用、原文格拖桿的滑過線維持藕荷,一張卡上有藕荷、外框是系統色;
`lint:tokens` 抓不到 `outline: '2px solid #8b5a71'` 這種色碼不在開頭的寫法(這次手動找到兩處),之後要補規則。

**何時推翻**:多米覺得卡片裡的勾選框也該跟系統 → 把 `.cardbox-card-body input`、`.cardbox-todo-checkbox` 移出品牌名單;
系統色在某些主題下太刺眼 → 改用深 2 / 淺 3 當底。

---

## 2026-11-01 — Ctrl + 方向鍵在卡片之間跳

**背景**:第三次 Windows UIUX 審查要「卡片之間用方向鍵移動」。純方向鍵已經是平移(沒選卡)、微移(選了卡)、進工具列(焦點在卡上 ← →)。

**選擇**:多米選 Ctrl + 方向鍵(A),不推翻那三條。挑卡用空間導覽的分數(沿方向距離 + 2 × 偏離距離,投影重疊時偏離為 0),
全板線性掃描;選取與焦點一起跳,目標不在畫面裡才 jumpToCard。程式在 `canvas/spatialNav.ts`、`canvas/jumpToNeighbor.ts`。

**代價**:Tab 仍一張一張走、順序是 rbush 查詢順序;純鍵盤使用者要知道 Ctrl + 方向鍵(已寫進快捷鍵表與新手上路)。

**何時推翻**:要照 Windows 準則把白板做成一個 Tab 停點(B:roving tabindex + 純方向鍵走卡),微移改 Ctrl + 方向鍵、工具列改 Shift+F10,這條的 Ctrl + 方向鍵就要讓出來。

---

## 2026-11-01 — lint:tokens 掛進 commit 前檢查,只查暫存的檔

**背景**:`npm run lint:tokens`(擋寫死色碼與 px 字級)寫好後一直靠人記得跑,強調色那輪就漏了兩處 `outline: '2px solid #8b5a71'`。多米選掛在 commit 前。

**選擇**:
- 不裝 husky(新套件要先問),用 git 內建的 `core.hooksPath` 指到專案裡的 `.githooks/`;`package.json` 的 `prepare` 跑 `scripts/install-hooks.mjs`,`npm install` 時自動設好,不是 git 資料夾就安靜跳過
- hook 跑 `check-tokens.mjs --staged`:只讀暫存區裡 `src/` 的內容。同一個資料夾常有兩條線同時改檔,掃整個工作目錄會被別人還沒 commit 的改動擋下來
- 規則補上色碼不在字串開頭的 TSX 寫法(border / outline / boxShadow 等),清掉 6 處漏網的寫死邊框
- `.gitattributes` 讓 `.githooks/*` 固定 LF:Windows 的 autocrlf 會把 `#!/bin/sh` 那行轉成 CRLF,hook 就跑不起來

**代價**:每次 commit 多跑一次 node(暫存幾個檔,一秒內);被擋時要嘛改、要嘛 `--no-verify`。CI 沒掛,本機 hook 被繞過就沒人攔。

**何時推翻**:常常有人 `--no-verify` 繞過 → 改掛 CI;規則誤擋太多 → 回頭收窄 TSX_HEX。

---

## 2026-11-02 — 強調色預設改回藕荷;時光機不做「回到原位」

**背景**:多米桌面版實機看 11-01 下午的成果。

**選擇**:
- 強調色預設藕荷,「跟隨 Windows」降為設定 → 外觀的選項。推翻 11-01「互動色跟 Windows 強調色」的預設值,`--ap-accent*` 與讀系統色的機制都留著
- 時光機拿掉「回到剛剛的位置」與 Esc 退回,提示卡回到 6 秒自動消失

**何時推翻**:要再把預設改成跟系統,只改 `accentStore.ts` 的 readPref 一行。

---

## 2026-11-02 — 卡片整張白、小地圖灰塊、卡片字級照網站文章頁規格

**背景**:多米實機看完說三件事:群組的淡藕荷底跟卡片標題帶的淡藕荷幾乎同色,卡片跟背景分不開;小地圖跟當時的展示圖不一樣;卡片標題太小,字級照他網站的文章頁規格(`domyweb-main/docs/文章頁字體規格.md`)。看過對照圖後選 A。

**選擇**:
- **卡片整張白**:`--cb-note-band` 改透明(淺深兩組都是),canvas 的 `noteBand` 同步;卡片陰影加深一階。推翻 2026-10-31「標題帶淡藕荷」的 A 案,代號留著
- **小地圖**:實心白底圓角面板,卡片畫成灰色實心塊(淺 #c9c9ce、深 #4a4a50),視框維持藕荷。推翻 2026-05-11「白紙 + 淺灰細邊」
- **白板卡字級 = 規格的手機那組**:卡片內文寬約 436px,接近手機欄寬 327px。H1 33 / H2 24 / H3 21 / 內文 17、行高 1.8,段距 1.3em,清單每項下距 10px,H2 上 1.6em 下 0.7em、H3 上 1.4em 下 0.9em。字型維持微軟正黑體(多米選 A,沒選明體標題:明體要把完整的 Noto Serif TC 包進安裝檔)
- **放大編輯 = 規格的電腦那組**:H1 44 / H2 30 / H3 25 / H4 19 / 內文 18、行高 1.9、字距 0.02em,段距 1.5em
- 白板卡跟規格不同的兩處:不加字距(canvas 量字不吃 CSS 字距,加了遠近交界會差斷行);H4 以下跟內文同大(canvas 把 #### 當段落畫)
- **canvas 同步**:`cardCanvasStyles.ts` 的字級、行高、段距、縮排、清單下距、圓點位置跟著改。找路層的卡片標題原本固定 12px,剛好等於舊 DOM 標題 16 × 0.75;現在改成 `max(12, 33 × zoom)` 取整,交界處 zoom 0.75 兩邊都是 25px 左右,拉更遠才固定 12px。`lod-seam.mjs` 量多米真資料 6 張卡,標題位置差 ≤ 1px

**代價**:現有卡片點進去編輯時會長高,白板上的排版會擠一點;字級變大後一張卡裝得下的字變少。找路層標題在 zoom 0.36–0.78 之間字級會變,量字快取多了十幾份(每種整數字級一份)。

**何時推翻**:多米覺得白板卡太大 → 降到 H1 26 / 內文 15 這一級(同比例);要明體標題 → 包 Noto Serif TC 進安裝檔,canvas 的 FONT_FAMILY 也要分標題用的那串。

---

## 2026-11-02 — 拿掉右下角小地圖;刪除項目滑過改淡紅

**背景**:多米實機看完字級與配色後的三個小地方。

**選擇**:
- 右下角小地圖拿掉(只拿掉掛載,`canvas/Minimap.tsx` 與 uiStore 的收合設定留著)。推翻同日上午「小地圖改灰色實心塊」的保留決定
- 選單裡的刪除項目滑過用 `--ap-danger-bg` 淡紅底 + `--ap-danger` 紅字,不再是 `--ap-danger-fill` 實心紅底白字;確認框的危險按鈕維持實心紅

**何時推翻**:要小地圖回來,把 `<Minimap />` 掛回 App.tsx 的 InfiniteCanvas 後面。

---

## 2026-11-02 — 固定標題上面不能放東西

**背景**:2026-11-01 起第一行的 H1 是固定標題、沒有拖曳把手,但別的塊還是能拖到它上面,放下去標題就不在第一行了。多米說要擋。

**選擇**:`dropTargetAtPoint` 遇到第一塊是固定標題(wrap 帶 `data-fixed-title`)時,從第二塊開始算落點;游標拖到標題上方,指示線畫在標題正下方,放開就落在那裡。只改落點計算,把手、搬移、群組邏輯沒動。

**何時推翻**:要讓標題能被擠下去 → 拿掉 `dropTargetAtPoint` 開頭那兩行。

---

## 2026-11-02 — 預覽也照三格貼合卡高

**背景**:三格版位的卡高只有在編輯中會貼合(`useEditorAutoFit`)。卡高比三格加起來矮的舊卡,預覽時第二格被壓到最小 44,點進去編輯一次才對齊。11-02 字級放大後幾乎每張舊卡都是這樣。

**選擇**:`SplitCardBody` 也量標題格、筆記內容、收合的原文列,用跟編輯中同一套算法(新檔 `card/splitHeight.ts`,不放 editor/ 底下免得把 Slate 拉進主程式包)貼合卡高。內容、metadata 變了或標題格換行時重算。多米真資料 50 張三格卡實測:預覽算的卡高跟進編輯算的一張不差,進出編輯不跳。

**代價**:第一次看到就全部對齊,多米的白板 50 張裡大多數卡高會變,6 組會變成疊在一起(多米說自己挪)。卡高常常比視窗高,e2e 用 `locator.dblclick` 點卡會卡在「捲進畫面」,`perf-panels` 改成滑鼠座標點卡片上半部。

**何時推翻**:要回到「點進去才對齊」,拿掉 `SplitCardBody` 的 `usePreviewAutoFit` 那一行。

---

## 2026-11-02 — 拉遠時畫出問題集卡的問題模組

**背景**:遠景 canvas 把問題集卡當標題帶卡畫,問題行是一般子彈、接在開場後面;拉近換成 DOM 時問題跳到卡片下半部的模組裡。

**選擇**:遠景解析多一種行 `question`(`- [?] `):頂層編號、答過了沒(行內有沒有指向卡片的 wikilink)。新檔 `canvas/cardCanvasQa.ts` 畫模組,數字照 DOM 量:第三格高度跟原文格共用 sourcePaneH、上緣 1px 線、標頭 32(「問題」+ 進度條 + n / m)、每列上下內距 11、文字左右各留 36、答過的列多一列卡片小標籤 33.1、圓章 24(答過實心、沒答空心)。近景那層畫底色、標頭、圓章與字;找路層照原文格的規矩不畫格子底色,問題的灰線與圓章落在第三格的位置。

**同日補完**:子問題(縮排的 `- [?]`)遠景另成一種行 `subQuestion`,照 DOM 的 14px 字、1.4em 縮排、2px 左線、上下內距 2、下距 4;答過的列畫淡底(左右多 8、圓角 8),問題底下畫答案卡小標籤(標題每次從 store 讀,找不到卡是紅底「未知卡片」);沒答的圓章改用 DOM 的淡框灰藕色。75% 倍率 DOM 與找路層每一列差 2px 內。

**子問題的「?」章拿掉(多米選)**:DOM 裡第十二輪給子問題的「?」章跟第十輪「細左線補充說明」撞在一起,章掉到文字左下、壓在線上、突出到下一列。多米選只留細左線,`App.css` 把問題模組裡縮排問題的章藏起來,遠景也不畫。

**已知**:近景 canvas(DOM 層排隊還沒掛上的卡,只出現一兩幀)的字整體比 DOM 高約 7px,是 drawSpans 沒加行高的上下半行距,所有卡都這樣,不是這次改出來的,沒動。

**注意**:`cardCanvasWayfinding.ts` 到 390 行,下次動它要先拆。

---

## 2026-11-02 — 結構層滑過或選取一張卡,鄰居的標題浮出來

**背景**:設計文件第 4 期寫「選取或懸停時,它的連線跟鄰居標題一律畫出來」,11-01 只做了連線。

**選擇**:結構層(卡片窄到不畫自己標題)滑過或選取一張卡,跟它有連線的卡(群組端點不算)在地標裡排第一順位,擠的時候別人讓位;標籤框改成強調色、2px,跟一般地標分得開。沿用地標的擺法(中間、正上、正下三個位置都撞才讓位),所以鄰居彼此疊在一起時還是會少幾張。

**注意**:`CanvasLayer.tsx` 到 350 行,下次動它要先拆。

---

## 2026-11-02 — 近景 canvas 的字對齊 DOM

**背景**:近景 canvas(DOM 層裡排隊還沒掛上的卡,只出現一兩幀)的字整體比 DOM 高 7–10px,原文內文反而低 12px,兩個錯剛好互相抵掉一部分。新探針 `scripts/feel-probes/near-text.mjs` 逐塊比墨水框。

**三個原因,三個改法**:
- 字從行框頂端畫(textBaseline 'top'),CSS 卻是把字型的 ascent + descent 放在行框正中間、上下各留半行距。改成 `cardCanvasStyles.baselineIn` 算基線、用 alphabetic 畫;內文、編號、原文標題列、問題模組標頭與答案卡小標籤都改。量字型用 `fontBoundingBox`,它是從「當下的 textBaseline」量起,所以 `fontBox` 一定先切回 alphabetic 再量;找路層標題的量法改成同一支
- 存檔格式是 `<summary>原文</summary>` 後面空一行,DOM parser 會修掉 details 內文前後的空行,遠景解析沒修,多畫一個壓扁的空段落(13.6)。`cardMarkdownParse` 照 DOM 修掉
- 原文標題列今天字級改版後是 41.4 高(行高 23.4),canvas 還是 38.8 / 20.8

**結果**:筆記卡、問題集卡十塊字(標題、筆記、原文標題列、原文內文、問題標頭、進度數字、問題)跟 DOM 差 1px 內;找路層交界 `lod-seam.mjs` 的數字跟改之前一樣。

## 2026-11-02 — 拿掉結構層:拉多遠都照找路層畫(標題在卡片裡、灰線、全部連線)

**背景**:多米看了 zoom 約 13% 上下兩張截圖,問差在哪、能不能都用上面那張。差別是 11-01 第 4 期的結構層:卡片在螢幕上窄於 64px(480 寬的卡約 zoom 0.133)時,卡片裡的標題改成浮在卡上的地標泡泡、灰線不畫、同一個群組裡的連線不畫。多米那組卡全在同一群組,一切過去線全不見,卡片一片空白。

**選擇(多米選「整個拿掉」)**:
- 刪 `landmarks.ts`、`cardGroupCache.ts`、兩者的測試與 `lod-landmarks.mjs` 探針;色票的 `structure` / `labelBg` / `labelBorder` 一起刪。11-02 早上的「鄰居地標」跟著沒了
- 連線拉多遠都全部畫,不再濾掉群組內的線,也沒有結構層的懸停強調
- 卡片裡的標題畫到連一個字加「…」都放不下為止:`TITLE_MIN_CARD_W` 64 → 24;`layoutTitleLines` 退到一個字都不剩時不畫孤零零的「…」
- 灰線門檻 `GREEK_MIN_LINE_PX` 4 → 2(約 zoom 0.13 → 0.065):4 剛好跟結構層同一個倍率切換,不降的話多米還是會看到「卡片變空白」那一刀
- 「比 40px 窄只剩色塊」那道門檻改成跟標題同一條(24px)
- 懸停浮出完整標題(`HoverTitle`)保留,門檻另立 `HOVER_TITLE_BELOW_W = 64`:卡片裡只剩一兩個字時還認得出是哪張

**量測**(`lod-profile.mjs` 5000 張 + 連線,改前改後交錯三輪,無頭 Chromium):zoom 0.08 / 0.05 改後 p50 16.0–17.4 對改前 17.3–18.0ms,改前 p90 那個 37–43ms 的尖峰(`pickLandmarks`)消失;zoom 0.12(一屏約 1460 張,現在每張都畫標題和灰線)改後 p50 15.8 對 12.5ms,JS self time 只多約 0.4ms,其餘是無頭的軟體光柵,WebView2 走 GPU 不落在主執行緒。真資料 `lod-real-shots.mjs`(補上載入連線)在 12% / 8% 看得到標題、灰線、連線。

**代價**:鳥瞰(卡片窄於 24px,約 zoom 0.05)時沒有任何標題,只剩色塊和線;要找卡就拉近或用搜尋。推翻 11-01 第 4 期的結構層設計(`docs/lod-redesign-2026-11-01.md`)。

## 2026-11-02 — 完整卡片的門檻改成設定值(預設 30%);窄到一行放不下兩個字只畫白卡片

**背景**:11-01 第 2 期把 DOM 門檻從 0.42 拉到 0.75(遲滯 0.72 / 0.78),理由是 0.75 以下讀不到內文。多米要 30–75% 也能直接操作卡片(工具列、調大小、點一下編輯),想調到 30%,並且要能自己在設定頁調。

**量測**(新探針 `scripts/feel-probes/dom-density.mjs`,真卡片、1920 × 1080、GPU 光柵):
- 照多米白板的原排法複製 25 份(1250 張):30% 一個畫面約 22 張完整卡片,平移 p50 4.5ms、p90 約 9ms、沒有超過 20ms 的幀;20% 約 31 張,p90 21ms 開始掉
- 卡片緊密排滿(`LAYOUT=packed`):50% 38 張 p90 15.7ms;40% 60 張 p90 23.5ms;30% 93 張 p50 25ms、57% 的幀超過 20ms。畫面上完整卡片超過 40–60 張就開始掉幀
- 多米:「要考慮的是自然狀況,不是擠滿狀況」,選 30%、不加張數上限(`FOVEA_DOM_CAP` 維持 300)

**選擇**:
- `uiStore.fullCardZoom`(localStorage `cardbox.fullCardZoom`,預設 0.3);設定 → 外觀 → 完整卡片,下拉選單 20%–100%
- `foveaIds.highTierAt` 每次讀設定值,遲滯改成照比例上下 7%(30% 時 0.279 / 0.321);`useCanvasTiers` 訂閱設定,改了不用動鏡頭就重判
- `TITLE_MIN_CARD_W` 24 → 36:多米看 6% 的畫面說只剩一個字沒意義。一行至少放得下兩個字才畫標題、灰線、角標,不然只剩白卡片(480 寬的卡約 7.5% 以下)
- `layoutTitleLines`:最後一行連「字…」都放不下時,「…」收到上一行尾巴,不再留沒有省略號的半截標題
- `lod-seam.mjs` 的逼近倍率改成照量測 zoom 的比例(以前寫死 0.6 / 0.9)

**交界**:30% 量 `lod-seam.mjs` 24 張卡,標題左緣 0px、上緣 1px 內,字高找路卡片 11 / 完整卡片 9–10:找路卡片的標題下限 12px(Windows 最小字級),完整卡片在 30% 標題約 10px,跨過去縮 2px。沒有為了對齊把下限降到 10。

**代價**:30–71% 的完整卡片字讀不到,但付 DOM 的錢;某一區卡片排得很密時,30% 拖動會頓。各層的完整清單見 `docs/縮放層級總表.md`。推翻 11-01 第 2 期「門檻 0.75」。

**同日追加:找路卡片標題最小字級 12 → 10px(多米選)**。30% 交界處完整卡片的標題是 33 × 0.3 ≈ 9.9px,找路卡片畫 12px,跨過去縮 2px。`cardCanvasTitle.TITLE_PX` 改 10(摺疊卡的一行標題同一個值),地標刪掉後沒人用的 `TITLE_LINE_H` / `TITLE_FONT` 一起拿掉。重量 `lod-seam.mjs` 30%:24 張卡字高兩邊相同,20 張上下緣差 1px 內,4 張字頂差 2px(9.9 對 10 的進位差,「滿」「荒」這類頂到上緣的字)。白卡片門檻 `TITLE_MIN_CARD_W` 維持 36px,倍率不變。代價:10px 低於 Windows 規範的最小字級 12px(W2-10),長輩或老花看找路卡片的標題會比較吃力。

## 2026-11-02 — 交界加過渡:完整卡片 ↔ 找路卡片淡入淡出 0.2 秒,找路卡片 ↔ 白卡片跟著縮放淡出

**背景**:多米:「交界處能否有絲滑動畫過渡?目前好像是直接切換的。」兩個交界以前都是一刀切:拉近跨過 32% 那一幀畫布把灰線換成小字、真卡片接著一張張蓋上;拉遠跨過 28% 那一幀真卡片全拿掉、畫布換回灰線;卡片窄到 36px 那一刻標題和灰線一起消失。

**選擇(多米選兩個都做)**:
- 完整卡片 ↔ 找路卡片:`foveaIds` 記換層時間(`TIER_FADE_MS` 200,淡到一半又換回來從目前比例接著淡),`canvasLayerDraw` 在這 0.2 秒同時畫兩種樣子。全部由同一張畫布畫:讓 DOM 自己淡的話縮放中 DOM 跟 canvas 差一幀,會有重影。拉近時 `computeFoveaIds` 淡完才掛 DOM、`useCanvasTiers` 的 `highTier`(SVG 連線)也等淡完,這段連線由畫布畫;拉遠時 DOM 立刻拿掉,畫布用自己的判斷不等 React 更新 domIds,不會空一幀。箭頭跟著完整卡片那一側淡(`drawLinks` 的 `arrowAlpha`)
- 標題只畫一份:第一版兩種樣子整張疊著淡,標題字級差零點幾 px(找路卡片取整數),一行十幾個字越往右錯越開,截圖看得出疊影。改成標題只畫找路卡片那一份、不透明,完整卡片那一份從標題下緣以下才畫(clip);標題字級在 0.2 秒內從一層漸變到另一層(`titleMetricsToward`,取到 0.1px),淡完換成真卡片時大小、斷行一致。摺疊卡只有一行標題,淡入淡出期間照找路卡片畫
- 找路卡片 ↔ 白卡片:卡片螢幕寬 48 → 36px(`FADE_FROM_W` → `TITLE_MIN_CARD_W`)標題、灰線、角標的透明度跟著降。跟著縮放走不跟時間走,地圖拉遠地名也是這樣淡;滾輪一格本來就是 150ms 平滑縮放,看起來是連續的
- Windows 關掉動畫效果(`reducedMotion()`)時完整卡片那個交界直接切換,跟鏡頭動畫同一個慣例

**量測**(`dom-density.mjs` 新增 `FADE=1`,GPU、1920 × 1080、自然排法 25 份;`WHEEL=1` 用滾輪三格跨過交界):快取熱了之後淡入淡出最慢一幀 17.8–18.7ms,跟直接切換一樣、沒有超過 20ms 的幀。第一次在某一區拉遠跨過交界有 2 幀約 35ms:完整卡片的畫法第一次畫那些卡要量字;直接切換在拉近時本來就有同樣的 2 幀。過程截圖(`SHOTS=<資料夾>`)確認淡完最後一幀跟真卡片掛上後一樣;`lod-seam.mjs` 30% 跟改之前相同。

**代價**:拉近後工具列、點一下編輯晚 0.2 秒才能用;第一次拉遠經過某一區多一次小頓點;拉遠換層在 28%,完整卡片的標題 9.2px 長到 10px 時長標題會重新斷一次行。

## 2026-11-02 — 完整卡片門檻預設改 50%;試用「拉遠時標題放大」

**預設 50%(多米選)**:`FULL_CARD_ZOOM_DEFAULT` 0.3 → 0.5,已經在設定頁選過的照原本的值。多米問交界動畫是不是固定在 30%:確認換層與淡入淡出都讀設定值(設 0.5 時拉遠到 0.46 才換、拉近到 0.54 才換,跳過去 100ms 時 DOM 還是 0、500ms 時掛好);他看到固定的數字,比較可能是桌面版一路熱更新、跑著改設定值之前的模組,這次把 tauri dev 整個重開。`lod-seam.mjs` 會把量測倍率寫進 localStorage,50% 量 14 張卡 13 張 1px 內、1 張兩行標題差 2px。

**試用「拉遠時標題放大」**:多米:「我在 50% 時是正常的,然後到 8%,這時候標題應該要越來越大,做一版給我比對。」`uiStore.titleGrow`(設定 → 外觀 → 拉遠時的標題,預設關)。打開時找路卡片的標題從交界處跟完整卡片一樣大(33 × 門檻),拉遠乘 √(門檻 / zoom),最大 28px;卡片窄到一行放不下 4 個字就跟著卡片縮,最小 10px;標題最多三行(`titleMaxLines`)。門檻 50% 時:35% 約 20px、25% 約 23px、18% 約 19px、12% 約 11px、9% 以下跟關掉一樣 10px。8% 附近卡片只有 38px 寬,要再大只能一行放兩個字或讓標題超出卡片,這版沒做,等多米比過再定。比完留一種,另一種連同設定選項拿掉。

**同日追加:留放大版(多米比過兩版後選)**。`uiStore.titleGrow` 與設定頁「拉遠時的標題」選項拿掉,`titleOwnPx` 只剩放大的算法,`TITLE_MAX_LINES` 2 → 3。標題字級改成跟著門檻算,`CanvasLayer` 改訂閱 `fullCardZoom`:設定頁改門檻時找路卡片的標題鏡頭沒動也要重畫。8% 附近照建議不再放大(卡片只有 38px 寬,只能一行兩個字或超出卡片),7.5% 以下照舊變白卡片。

## 2026-11-02 — 縮放中找路卡片的標題不重排,停手後才重排並淡入淡出

**背景**:多米:「字體放大,然後滾輪縮放,字體會一直抽動,體驗很差。」拉遠時放大的標題字級跟卡片寬往相反方向變(拉遠卡片變窄、字變大),縮放的每一幀一行放得下的字數都在變,字在行與行之間跳;字級取整數,大小也一格一格跳。

**選擇**:跟點陣底(`DotGridLayer`)同一個做法,新檔 `canvas/cardCanvasTitleBlock.ts`:縮放中照「排版倍率」排好的斷行與字級,整塊(字級、行距、內距)用 transform 跟著卡片等比縮放;倍率停 200ms 不變才照現在的倍率重排,150ms 舊的淡出、新的淡入,灰線的起點跟著兩份標題的高度內插,不跳。一路縮放差到 1.6 倍時中途先重排一次,標題不會縮到太小或放到太大。DOM 層、換層淡入淡出中照現在的倍率排、不凍結(換層那 0.2 秒的字級漸變照舊),進到找路層時才不會拿很久以前停手的倍率去縮放。`canvasLayerDraw` 回傳下一幀要隔幾 ms(停手後要等一下再畫一次讓標題重排),`CanvasLayer` 用 setTimeout 排。Windows 關掉動畫效果時重排不淡入淡出。

**量測**:新探針 `scripts/feel-probes/title-zoom.mjs`(真資料,對準「為什麼觀察身體能得到解脫?」,滾輪連轉三格每 60ms 存一張):拉遠 32% → 20%、拉近 20% → 31% 兩個方向,縮放途中標題的斷行都沒變,停手 0.2 秒後淡入淡出換成新的斷行。`lod-seam.mjs` 50% 跟之前一樣(14 張 13 張 1px 內)。

**代價**:拉遠時標題在縮放中會先跟著卡片變小,停手後才放大到該有的大小(跟地圖 app 拉遠時地名的行為一樣);重排那 0.15 秒兩份標題疊著淡。

## 2026-11-02 — 找路卡片的標題改回跟著縮小

**背景**:多米實機看過「拉遠時放大」:「我覺得字體放大版不好,改回原版好了。」

**選擇**:`titleOwnPx` 改回 33 × 倍率、最小 10px(取整數),`TITLE_MAX_LINES` 3 → 2,拿掉 `TITLE_GROW_MAX`。字級不再跟著門檻算,`titleOwnPx` / `titleMetricsAt` / `titleMetricsToward` 拿掉卡片寬參數。`CanvasLayer` 訂閱 `fullCardZoom` 留著:門檻變了哪些卡畫成找路卡片也跟著變。

**留著的**:縮放中標題不重排(`cardCanvasTitleBlock.ts`)。它是為放大版做的,但跟著縮小的標題照樣有兩處會跳:字級取整數一格一格跳;縮到 10px 以下卡片還在變窄、字不變,一行放得下的字數每幀都在變。留著的代價是 10px 以下縮放中字會先跟著卡片變小,停手 0.2 秒才回到 10px。


## 2026-11-02 — 找路卡片的標題縮放中完全不重排:30% 以上等比縮放,以下一行右緣淡出

**背景**:多米:「zoom 從 200% 到 50%,標題都是很順的。但是從 50% 到 7%,標題就很怪一直在變化。」完整卡片的 h1 斷行在設計座標,縮放只是等比縮小。找路卡片的標題字級是 33 × 倍率取整數、10px 封底,封底以下卡片變窄字不變,一行放得下的字數每個倍率都不同;「縮放中不重排」又讓字先跟著卡片縮、停手或差 1.6 倍時彈回 10px 換一種斷行,50% 拉到 7% 中途換三四次。

**選擇**(多米從三案選 A):`cardCanvasTitleBlock.ts` 重寫,沒有模組狀態。
- 字縮到 10px 以前:照門檻那一刻的斷行與字級排一次,整塊等比縮放,跟完整卡片一樣順。排版字級取整數(門檻 50% 是 17px):用 16.5px 時 lod-seam 交界 14 張有 4 張字頂比 DOM 高 2px,取整後 14 張都在 1px 內。換一行模式的倍率照 17px 縮到剛好 10px 算(0.294),字級接得上
- 10px 以下:固定一行,整串標題畫出去,在卡片右緣 10px 寬淡出(文字色的漸層,clip 到卡片內),不加「…」。卡片變窄看起來是邊緣把字蓋住。長標題只畫到右緣那個字
- 交界往上 1.25 倍那段,第二行照倍率淡掉,灰線起點跟著往上收
- 右上角標讓出來的寬:斷行照「這張卡有角標」留,而且照換一行模式那個倍率留(縮到那裡剛好放得下角標),角標因卡片太小不畫時斷行不變
- 停手重排、1.6 倍中途重排、交叉淡入淡出、`CanvasLayer` 的延遲重畫全拿掉;`titleOwnPx` / `titleMetricsAt` / `titleMetricsToward` 刪掉

**量測**:`title-zoom.mjs` 一行標題的卡 45% → 6.4%、兩行標題的卡 45% → 13.6%,逐幀斷行都沒變,只有等比縮小、第二行淡掉、右緣蓋字。

**代價**:30% 以下長標題只看得到開頭幾個字(以前兩行加「…」),要看完整的靠滑過浮出(卡片窄於 64px 才有)。門檻設得比 30% 低時找路卡片全程一行,換層時完整卡片的第二行才出現。

---

## 2026-11-03 — productName 改成「藕記」(推翻 10-29 保留 Topoi 那條)

**決定**:`tauri.conf.json` 的 `productName` 由 Topoi 改為「藕記」,從 0.2.1 起。多米看到桌面捷徑還叫 Topoi,問為什麼。

**為什麼現在改**:10-29 留著 Topoi 是怕升級時安裝程式認不出舊版、裝成第二個 app。repo 是私人的,裝過的人很少,痛一次換來 Windows 捷徑、開始功能表、應用程式清單、Mac 的 app 名稱與 Dock 全部叫藕記。另一條路(productName 不動,用 NSIS 掛鉤改捷徑名)只顧得到 Windows,Mac 還是 Topoi.app,沒選。

**一起改的**:
- MSI 改用 `zh-TW` 語系:WiX 預設 en-US 是 1252 字碼頁,中文產品名稱打不出 msi。msi 檔名多了 `_zh-TW`
- CI 上傳檔名改 `Ouji_[version]_[arch][setup][ext]`:GitHub 會把 release 檔名裡的非英數字元換掉

**沒動的**:`identifier`(`tw.domi.cardbox`,設定與 WebView 資料跟著它)、預設資料夾 `$HOME/Topoi`、執行檔名 `topoi.exe`(cargo 套件名,`mainBinaryName` 沒設時不跟 productName)、MSIX 的 displayName(要先在 Partner Center 改名)。

**代價**:裝 0.2.1 後電腦會同時有「Topoi」和「藕記」兩個 app,舊的要手動移除。移除舊 Topoi 時不要勾「刪除應用程式資料」:兩者 identifier 相同,勾了會清掉新版的設定(卡片在 `~/Topoi`,不受影響)。Mac 的 Topoi.app 也要自己丟垃圾桶。

---

## 2026-11-14 — 設計代號改由 domy-design 產生(桌面設計系統第二步)

**決定**:中性色、字級、字型、陰影、毛玻璃、藕荷六階不再寫在 theme-apple.css 與 App.css 開頭,改由 domy-design v1.2.0 的 `tokens/desktop.json` 產生,`scripts/sync-design.mjs` 複製進 `src/design/`,main.tsx 最先 import。多米 11-14 選「domy-design 加桌面層」、「藕記中性色保留現值」,並同意動 `canvasPalette.ts`。計畫在 `.uiux-win/05-設計代號/設計系統計畫.md`。

**為什麼複製不裝套件**:domy-design 是私人 repo,當 npm 依賴 CI 要另給 GitHub 權限;也不算新增套件。代價是改了 domy-design 要記得跑 `node scripts/sync-design.mjs`,`--check` 可以比對。

**留在藕記的**:問題集五色與 `--cb-note-band`(App.css 開頭,淺深兩組)、z-index 表。照 domy-design 的規矩,app 自己功能的東西不進套件。

**canvas**:`canvasPalette.ts` 有 CSS 代號的 19 個值改讀 `desktopTokens`,不再手抄;canvas 自有的色與問題集色照舊寫死。`accentColor.ts` 的 SURFACE 也改讀它。

**驗證**:改前改後讀出淺深兩種的所有 CSS 變數、color-scheme、canvas 色票,全部相同(`--ap-font` 只差宣告中間的換行);截圖淺深各一張逐像素比對 0 差異(有一次差 1 個像素在連線箭頭尖端,重拍消失,是反鋸齒誤差)。

**還沒做**:新增的 `--sp-*` / `--r-*` / `--dur-*` 還沒有規則用到,第三步才換。`src/canvas/` 裡 cameraAnimation.ts、cardCanvasStyles.ts 的註解還寫「theme-apple.css 的 --ap-spring / --ap-font」,canvas 檔這輪只核准動 canvasPalette,沒改。

---

## 2026-11-14 — 間距、圓角、陰影、轉場時間收成設計代號(桌面設計系統第三步)

**決定**:`src/app/*.css` 732 處換成 `--sp-*` / `--r-*` / `--ap-shadow-*` / `--ap-ring` / `--dur-*`,卡片內容一起改,canvas 常數跟著改。多米選:卡片內容一起改、不在階梯上的值「最近一階,一樣近往大的收」、陰影一起收。對照表與量測在 `.uiux-win/05-設計代號/第三步對照表.md`,改前改後截圖在同資料夾 `第三步對照/`。

**規則**:間距 3→4、5→6、7→8、9→10、11→12、14→16、18→20、22→24、28→32,1px 以下與 36px 以上不換;圓角 2、3→4,5→6,7→8,9→8,10、14、16、18→12;陰影照模糊歸 card / float / menu / modal,`0 0 0 3px` 的焦點光暈換 `--ap-ring`(跟系統強調色);迴圈動畫不收。白板卡片圓角 14 → 12,內距 18 22 20 → 20 24 20。

**canvas**:`PADDING_TOP` 18→20、`PADDING_LEFT/RIGHT` 22→24、`LIST_PREFIX_W` 22→24、`QUESTION_PAD_Y` 11→12、子問題內距 14→16、筆記卡 `TITLE_PAD_BOTTOM` / `NOTES_PAD_BOTTOM` / `SRC_BODY_PAD_BOTTOM` 14→16、`COLLAPSED_RADIUS` 9→8。`lod-seam.mjs` 50%:改前 14 張有 2 張差 2px,改後 14 張全在 1px 內。真實資料只有筆記卡,一般卡與問題集卡的常數是照 CSS 推的。

**卡片陰影**:平常與滑過的原值都落在 float,滑過會沒反應;改成平常 float、滑過與抓起來 menu。平常沒有退回最淡的 card,保留 11-02「卡片在群組淡底上也要浮得起來」的加深。

**順帶**:`check-tokens.mjs` 加擋寫死的圓角與陰影;domy-design v1.3.0 加 `shadow-modal`、`ring`,刪 `--ap-radius-card` / `--ap-radius-pill`。桌面版設計系統的 Artifact:https://claude.ai/artifact/MGsj7dBeqp8CYdurayY2TJ

---

## 2026-11-14 — app 圖示換成 v3(ouJi-round)

**決定**:多米指定 `icons-v3-flat/ouJi-round.svg` 當藕記 app 圖示。深梅紅漸層方底、奶油色藕片斜放。Windows / Mac 不會自己切角,`src/assets/brand/ouji-app-icon.svg` 套圓角 228;ico、Store、Mac、android / ios 全部從這張重新產生,favicon 同一張。

**小尺寸**:舊流程 32 以下用剪影、16 逐像素手畫,是為了淡藕荷底在工作列看不見。新圖深底淺藕片,直接縮到 16 還認得出,改成單一來源,`build-icons.mjs` 的 `PIXELS_16` 拿掉。

**沒動的**:工具列的藕片 logo、介面藕荷色 `#8b5a71`(新圖示底色 `#8A1F5E` 偏桃紅,兩者不同,要不要統一待多米決定)。細節在 `.uiux-win/05-設計代號/app圖示規格.md`。

---

## 2026-11-14 — 紅色換赭紅、成功綠收斂

**決定**:多米看設計系統的對話框、選單、toast、按鈕,嫌紅色 `#d70015` 太刺眼。從三組候選(磚紅、玫瑰紅、赭紅,對照圖 `.uiux-win/05-設計代號/紅色候選對照.png`)選 C 赭紅:淺色 `#9c4a42`、淡底 `#f3e9e7`、深色字 `#d9948a`;紅底按鈕與錯誤 toast 兩種主題都 `#9c4a42`(白字 6.1:1)。玫瑰紅沒選,它跟藕荷主要按鈕太像,刪除鍵分不出來。

**一起改**:成功綠 `#248a3d` / `#30d158` 換 `#4d7556`,飽和度跟赭紅一樣收斂,白字 5.3:1,解掉成功 toast 白字對比不及格的舊問題。值改在 domy-design v1.4.0;`theme-apple-overlays.css` 的錯誤 / 成功 toast 是這兩色的 92% 不透明版。

---

## 2026-11-15 — 版面重排:方向 C 浮島(第 1–3 片)

**決定**:多米 11-14 說「參考 domy-design 重新設計全部 UI」,選「連版面一起重排」。三個方向的線框(A 頂列、B 導覽軌、C 浮島,`.uiux-win/03-線框/`)多米看過後選 C。核心動作卡多米跳過沒填(閘門 1 未過),方向是多米自選、沒做方向測試(閘門 2 降級),都記在 `.uiux-win/閘門紀錄.md`。線框照「白板是主角」這條工作假設畫,那是 Agent 訂的,不是多米的決定。

**做了什麼**:

- 頂部一整條拆成三塊島:左島(卡片庫開關、Logo)、搜尋框、右島(卡片資訊、設定)。
- 下方中央新增工具塢(`BottomDock.tsx`):新卡片、問題集、群組、時光機、問 AI。問題集與群組原本只在白板右鍵。
- 卡片庫、AI 助理、卡片資訊改成浮在白板上的卡,上緣在島下面、下緣在工具塢上面(各留 68px),不再貼邊整條。卡片資訊原本是蓋住白板的遮罩加置中的框,改成跟 AI 助理佔右邊同一塊位置、一次開一個(`uiStore` 的 setter 互斥),兩邊標題列放同一顆切換鈕(`RightPanelSwitch.tsx`)。兩個元件沒有併成一個。

**動到 `src/canvas/`(多米 11-14 核准)**:`InfiniteCanvas.tsx` 的可見寬度不再扣面板寬(`effectiveW = size.w`)。面板浮著之後四周都露出白板,扣了會漏畫。`Minimap.tsx` 與 `canvasNav.ts` 沒動:它們算的是「沒被面板擋住的區域」,新卡片落點、整板塞進畫面、小地圖視框照舊避開面板才對。

**量測**(`scripts/feel-probes/panel-cost.mjs`,5000 張、1280×800、兩側面板都開、中鍵平移 3 秒,無頭關 vsync,改前改後交錯兩輪):DOM 卡 11 → 19(等於面板全關時的張數);幀間隔 p50 2.2 / 2.8 → 2.7 / 2.7ms,p90 5.4 / 5.2 → 8.1 / 8.6ms,最慢 17.8 / 13.8 → 14.5 / 15.0ms。p90 多了約 3ms,離 16ms 還遠,沒有改成「只扣面板蓋住的矩形」。

**拆檔**:`theme-apple-chrome.css` 原本 420 行,頂列那段搬到 `theme-apple-toolbar.css`,面板的浮動樣式放新檔 `theme-apple-panels.css`。

**還沒做**:窄視窗的收法(第 4 片)、右鍵獨家指令補入口(第 5 片)、按鈕收成四格(第 6 片)、設定窄版(第 7 片)。Tauri 桌面版沒實機看過;`.uiux-win/03-線框/視窗與輸入檢查表.md` 的「待實機」都還沒跑。群組預設尺寸 400×300 在 `newCardAtCenter.ts` 與 `CanvasContextMenu.tsx` 各寫一份。

---

## 2026-11-15 — 按鈕收成兩種長相、兩種尺寸(設計系統第四步,第 6 片)

**決定**:13 種按鈕 class、7 種高度(22 到 36)收成 `src/ui/button.css` 的 `.ui-btn`(工具列,沒有框)與 `.ui-action`(對話框,灰填色),各有 32 與 28(`.is-sm`)。對照表在 `.uiux-win/05-設計代號/按鈕對照表.md`。舊規則從 App.css、theme-apple-chrome / overlays / settings / toolbar 刪掉 60 條,App.css 4986 → 4772 行。

**沒做成 React 元件**:按鈕沒有共用行為,只有長相,一份 CSS 加 class 名就夠。原計畫寫 `src/ui/` 放 Button 元件,這裡偏離了。

**對話框按鈕用灰填色,沒照設計系統 Artifact 的「白底加細框」**:Artifact 的 `dd-action` 是照 App.css 的值抄的,那些值在藕記早就被 theme-apple-overlays 蓋掉,實際畫面一直是灰填色。照實際的做,畫面變動最小;Artifact 那邊待多米決定要不要改。

**卡片標題列按鈕維持 26**:尺寸綁卡片版位與 canvas 遠景,要動 `CARD_STYLE_VERSION`,不在這輪。

**順帶**:卡片庫那列的搜尋框原本就比面板寬 6px(輸入框 `min-width: auto`),按鈕變 32 之後變成 14px,補了 `min-width: 0`。

**驗證**:tsc、eslint、check-tokens、vitest 263、playwright 58 過 1 略過。各畫面的按鈕用 Playwright 量過,高度只剩 32 與 28。

---

## 2026-11-15 — 設定對話框的窄版(版面重排第 7 片)

**決定**:設定維持對話框(線框畫過整頁版,沒採用:改設定時看得到白板,換主題馬上有回饋)。640 以下原本就把分類清單收到上方橫排,但五個分類擠在 470 寬裡字會折成兩行、三選一的選項卡一行只剩兩三個字。改成分類不折行、收掉圖示(五個剛好放得下,再窄橫向捲),選項卡直排,內距從 32 收到 16。線框寫的「小寬度收成下拉」沒做:橫排五個放得下,少一次點擊。

**版面重排七片到此做完**,還沒做的:

- 選到連線或群組時的浮動工具列(反轉方向、選兩端、編輯群組、刪除群組仍只在右鍵)
- 摺疊卡片、複製卡片沒有看得見的入口
- 卡片標題列按鈕 26 → 28(綁 canvas)
- 28 這一階回寫 domy-design;設計系統 Artifact 的 dd-action 跟實際不一致
- 卡片庫開著時畫面上兩顆主要按鈕
- Tauri 桌面版實機:貼齊、顯示縮放 150%、文字放大、純鍵盤、觸控、Ctrl+N(`.uiux-win/03-線框/視窗與輸入檢查表.md` 的「待實機」全部)
- 核心動作卡仍是暫定(閘門 1 未過),方向沒給新的眼睛測(閘門 2 降級)

---

## 2026-11-15 — 連線與群組的右鍵指令補上看得見的入口

**決定**:右鍵選單不准有獨家指令(觸控沒有右鍵、純鍵盤叫不出來)。補兩個入口:

- **連線**:點一下連線(原本就會選取),線中點上方浮出小工具列:反轉方向、選兩端、刪除(`src/link/LinkSelectionBar.tsx`)。三個動作抽到 `linkActions.ts`,跟右鍵選單共用。反轉後 id 會換,工具列把新的那條選回來,可以連按。
- **群組**:標題旁多一顆「更多」鈕,開的是原本那個右鍵選單(`SectionContextMenu`),不另做一份。群組沒有「選取」這個狀態,所以沒做成浮動工具列。從這顆鈕開選單時,「新卡片」的落點是群組中心(右鍵時是游標位置)。

**位置**:連線工具列用貝茲曲線 t = 0.5 的點換螢幕座標,只在有選取連線時訂閱相機與卡片位置。沒套 `ap-pop` 動畫:它動 transform,會蓋掉置中位移。

**還沒有路的**:這兩個入口滑鼠與觸控點得到,純鍵盤還是選不到連線(Tab 走不到線),鍵盤拉線也沒有。留給互動那一步。`SectionFrame.tsx` 到 386 行,下次動它要先拆。

---

## 2026-11-15 — 聚光燈提示:用到才出現,不做開場導覽

**背景**:多米拿另一個 app 的新手引導(問卷 → 三步聚光燈)和一份 iOS 版 coach marks 規格來,問藕記用不用得上。

**決定**:用,但改成四個各自等條件的提示,沒有開場連續導覽。基本操作已經有歡迎卡和設定的「新手上路」在教;歡迎卡指不到的是白板以外的按鈕,而且那些功能要有一定數量的卡才有用,第一天講了也記不住。

- `link.drag`:自己建到第 5 張卡、退出編輯時,照亮那張卡的連線鈕。拉過連線就不提示
- `search.semantic`:卡片數到 30 之後第一次把焦點放進搜尋框,照亮「語意」。啟動時就超過 30 張的人(老使用者)直接算看過
- `timemachine.try`:白板上有卡 30 天沒改,啟動 3 秒後照亮時光機鈕(門檻共用 `timeMachine.ts` 的 `STALE_MS`)
- `ai.privacy`:第一次開問 AI 面板,照亮輸入框,講「只有按送出時才會送出去」

**跟手機版不同的地方**:黑幕與光圈都是 `pointer-events: none`,被照亮的按鈕照常可按;Esc(capture 階段攔,只關提示)、點說明卡以外、滾輪、開始編輯卡片都會關掉。一次啟動最多一個。編輯中、組字中、設定或確認框開著、拖曳中不出現,而且不排隊,等下次條件成立。

**規格寫了、實作時改掉的三件事**:

- 小地圖的提示拿掉:`Minimap` 在 2026-11-02 就從 `App.tsx` 拿掉了,沒有目標可照
- 「先選一個 AI」改成 `ai.privacy`:AI 面板裡沒有通往設定的入口,而且桌面版預設走本機 CLI,本來就是可用的。改講資料什麼時候送出去
- 黑幕不用「擴散 9999px 的 box-shadow」:那會讓合成層大到上萬像素。改成全螢幕一層加 `clip-path: path(evenodd, …)` 挖洞

**沒動的**:`src/canvas/`、`cardStore.ts`、`ime.ts`、markdown 轉換都沒改。目標靠 `data-coach` 屬性找(四個元件各加一個屬性)。建卡計數用訂閱 `cardStore` 看 size 多一,不進資料模型;看過紀錄存 localStorage `cardbox.coach.v1.seen`,不進資料夾。`?seed=` 與 `?e2e=1` 不掛觸發。

**還沒做**:吉祥物頭像(先用藕記標誌)、「附近卡片」的提示(那個面板還沒做)。文案與門檻(5 張、30 張、30 天)是 Claude 先訂的,沒有給沒用過的人測過。

**何時推翻**:實測發現使用者一律秒關,或提示出現的時機打斷人,就把那一個從 `coachHints.ts` 拿掉;四個都這樣就整套收掉,設定頁的「新手上路」本來就在。

**同日第二輪**:補上淡出(提示關掉時元件已卸載,留一份不能互動的分身在原地淡掉,不在 store 裡多一個「離場中」狀態);加 `scripts/feel-probes/verify-coach.mjs`,無頭瀏覽器驗四個提示的觸發與位置、深色、對比主題、窄視窗、減少動態,25 項全過;整套 e2e 58 過。九支 e2e 是不帶參數開 `/` 的,提示的觸發有掛上,沒有因此變紅。

---

## 2026-11-15 — 吉祥物:蓮蓬頭套的火柴人,只放四個地方

**背景**:多米有一份火柴人動作庫(身體是八個關節角度,頭套是一張可替換的圖,十二個動作),要藕記也有角色。

**造型**:畫了三個候選(藕片、蓮蓬、藕節)給多米選,他選蓮蓬的形狀、藕片的顏色,不要綠色。定案是米色蓮蓬、藕荷色的邊與蓮子孔。候選頁留在 `docs/brand/mascot-candidates.html`,十二個動作都在裡面,之後要加動作從那裡搬。

**放哪裡**(多米四個都選):操作提示說明卡的頭像、空狀態(空白板、沒有標籤、沒有連結)、AI 回覆中、時光機提示卡。不放白板上、不常駐:藕記是每天開好幾小時的工具。慶祝、連續天數、拜託評分這幾個動作沒搬,筆記軟體用不到。

**做法**:

- `poses.ts` 是動作(只搬五個:待機、揮手、指向、思考、聳肩),`render.ts` 把姿勢畫成 SVG 字串,`Mascot.tsx` 每幀把字串塞進 `<g>`。不走 React state:一格四十個節點,用 state 會讓父元件每幀跑協調
- 用 `innerHTML` 是因為字串只由程式裡的數字與固定標籤組成,沒有外部輸入;有一條單元測試鎖住「輸出只有 g / line / path / ellipse / circle / rect」
- 顏色全部在 `mascot.css`:圖形只掛 `mk-*` class。蓮蓬的邊用 `--ap-accent`,使用者換強調色會跟著換;臉固定淺底深字,深色主題不反轉
- 小頭像(28 / 36 / 56 px)只取頭:整個人縮到那麼小只剩一條線。底是圓角方塊,圓底會切到蓮蓬上緣的兩個角
- 元件掛著才跑 rAF,卸載就停;「減少動態效果」開著時只畫一格

**被取代的**:空白板、沒有標籤、沒有連結、時光機四張 ChatGPT 生的靜態插圖。`illustrations/index.ts` 不再 import 它們,所以不進 bundle;webp 檔沒刪,要換回來把 import 加回去。新手上路的三張照片場景沒動。

**沒做**:動作之間的轉場(動作庫有 0.28 秒的混合,這裡每個位置只有一個固定動作,用不到)、其他七個動作、指向的另外三個方向。

**何時推翻**:多米實機看了覺得吵,先把 AI 回覆中那個拿掉(它出現得最頻繁);整個不要就把四個位置換回 `ILLUSTRATIONS` 的圖。

---

## 2026-12-09 — 方向 A 索引卡:卡片版面(第 3 期)與遠景跟上(第 4 期)

**做了什麼**:標題底下的分隔線換成藕荷 35% 的細線,左右縮進到內文的左右緣;標題格下距 16 → 10。右上角印盧曼編號章(沒有編號不印),問題集 / 草稿角標排在章的左邊。下緣一列頁腳:最多兩個標籤膠囊加「+N」,右邊是連進來 / 連出去兩個數字(12px),取代以前的「↩ N」。點連進來照舊開卡片資訊捲到反向連結,點連出去捲到「連出去」。DOM 在 `src/card/CardFooter.tsx` + `cardIndex.css`,遠景在 `cardCanvasNote.ts`(抬頭線)、`cardCanvasBadges.ts` / `cardCanvasWayfinding.ts`(章與連結數)。

**頁腳是內文之後真的一列(同日第 3b 期,多米選)**:第一版把頁腳疊在內文格的下內距上,跟最後一行字只隔 2–3px,手動拉矮的卡還會疊到被裁的字。改成卡片直向 flex 的最後一列(高 24 = 字 16 + 下距 8),內文 flex: 1、在它上緣裁掉。三條自動貼合高度的路(預覽 usePreviewAutoFit、編輯中 useEditorAutoFit、雙擊下緣 resetToAutoHeight)都改用 `splitHeight.cardChromeH` = 工具列 + 頁腳,頁腳是量 DOM,沒標籤沒連結的卡量到 0、不長高。頁腳編輯中也在,進出編輯卡高不變。頁腳出現或消失(加第一條連結、拿掉最後一個標籤)不會換 Card 物件,兩個 auto-fit 各掛一個只看卡片直屬子節點的 MutationObserver 重算。遠景 canvas 照 `CARD_FOOT_H`(cardCanvasBadges.ts)從卡高扣掉同一截再排格子與灰線。

**既有的卡怎麼長高**:沒有載入時的整批重算。標題帶 / 筆記 / 問題集卡在 DOM 層掛上時本來就會跑一次預覽 auto-fit,有標籤或連結的就在那時長 24px,只有拉近看過的那幾張會動,寫回的是 index.json 的位置高度,不是卡片 md 檔。平鋪卡(第一行不是標題)第 3c 期起也在掛上時貼合(`usePlainAutoFit`),但只長「被頁腳擠掉的那一截」:差距在一列頁腳以內才長、只長不縮。平鋪卡以前預覽不貼合,匯入的長卡本來就裁在卡底,不能一掛上就整張撐開。手動拉過高度的卡不長,內文在頁腳上緣被裁。

**長高時把下方的卡往下推(第 3c 期)**:所有自動貼合都走 `autoFitResize`,長高時用 rbush 查正下方、左右有重疊(同一欄)、卡頂在舊下緣以下的卡往下推;間距保留原本的、最多 16;被推的卡再推它下面的(連鎖)。長高前就疊到的卡一張都不動。規則是純函式 `pushDown.ts`(有單元測試),推完一次 `moveManyTo` 寫回。跟自動貼合一樣不進 undo:auto-fit 的 resizePlacement 一直不寫 history,推開是它的副作用。藕記沒有鎖定 / 釘選卡片的概念,群組框不參與(左右重疊就算同一欄)。量過:5000 張 seed 載入後閒置不動任何一張;拉到 60%(31 張掛上 DOM)時 429 張的位置或高度變了,seed 是 320 一格的密排格子,有連結的卡一長高就整欄往下連鎖推。多米的白板若有很長的一欄緊貼的卡,第一次看到時那一欄會整個往下移。

**遠景的編號章不擠標題的寬**:DOM 的章在工具列那一條、標題上面,不影響標題斷行。找路層如果替章讓寬,交界處 canvas 的標題會比 DOM 早一行換行(第一版就是這樣,「第一性原理不是口號」在 50% 被拆成兩行)。所以斷行只讓問題集 / 草稿角標(跟以前一樣),章改成「拉遠到第一行標題伸到章底下就不畫」。問題集卡在交界處標題比 DOM 早換行,是 11-01 角標就有的情形,這次沒動。

**交界對齊**(無頭 Chromium,同一個 zoom 從下面上來 vs 從上面下來,門檻 0.5 與 0.75,淺色與深色):抬頭線位置差 0–1px,標題字頂差 0–2px(標題位置這次沒改),字底差 0–1px。

**效能**(5000 張 seed + 連線,每張都給編號與標籤,只換 src/canvas 的五支檔,前後交錯各三輪,pan 幀距 p50 中位數,ms):45% 4.0 → 4.3、30% 5.4 → 5.4、20% 10.3 → 10.0、15% 14.3 → 13.8、5% 15.6 → 16.4、0.4↔0.12 縮放 7.0 → 7.5。最大是 45% 的 +0.3ms(+7.5%),其他在噪音範圍內。

**頁腳進版面流後再量一次**(同樣 5000 張、只換 canvas 那幾支檔,前後交錯六輪,p50 中位數,ms):45% 4.9 → 5.2、30% 5.85 → 5.8、20% 10.55 → 10.35、15% 15.3 → 15.75、5% 20.8 → 16.7、縮放 8.35 → 8.2。45% 多 0.3ms(+6%),其他在噪音範圍內。交界:抬頭線差 0–1px、標題字底差 0–1px、字頂差 0–2px(淺色;深色量字頂會吃到編號章的亮字,不準)。

**改成只推一層(同日,多米拍板)**:連鎖推在密排白板上一拉近就動了 429 張,整欄往下移會打亂空間記憶。改成只推正下方那一層,被推的卡可能稍微壓到再下面一張,接受這個代價。

**何時推翻**:多米覺得「壓到下一張」比「卡片移動」更煩,再考慮恢復連鎖;或覺得連一層都在亂動,就退回疊在卡上的頁腳。

---

## 2026-12-09 — 時光機偶遇卡與鳥瞰地名(方向 A 第 6 期)

**時光機**:按下去不再直接飛走,先停在一張偶遇卡上(`src/app/TimeMachineSheet.tsx`),Enter 飛過去、Space 換一張、Esc 或點外面關掉。卡上沒有吉祥物(多米要求),吉祥物在其他三個位置照舊。

- 右上角寫「N 天沒動過」,不寫設計稿的「沒打開」:時光機挑卡用的是 `updatedAt`(最後編輯時間),藕記沒有記「最後打開」,寫「沒打開」不是實話。之後真的記了瀏覽時間再換字。
- 「這張先別再翻到」寫在 `card.metadata.timeMachineSkip`,走 `applyMetadataBatch`(Ctrl+Z 收得回來,toast 也有「復原」)。放 metadata 不放 localStorage:換電腦、同步資料夾也要記得。卡片型別沒動(用的是 `CardMetadata` 的預留欄位)。副作用:`setMetadata` 會把 `updatedAt` 推到現在,所以鳥瞰的「上次寫卡」圖釘排除標過的卡,不然標完一張舊卡,圖釘就跑到那張卡上。
- 標完自動翻下一張:按這顆的人通常還想繼續翻。全部都標掉時 toast 說「能翻的卡都被標成別再翻到了」。
- 建議列只在語意索引已經有東西時出現,「連起來」跟卡片資訊側欄走同一條建線路(搬到 `src/link/connectCards.ts` 共用)。

**鳥瞰地名**(`src/canvas/placeLabels.ts`):縮到 25% 以下開始淡入、20% 以下全亮(`placeZoom.ts`),每個群組名畫成群組中央的地名膠囊,螢幕上固定 18px 粗體,後面帶張數。畫在 CanvasLayer 那張 canvas 的最上層,沒有新增 DOM。

- 框上緣原本的群組名(DOM,`SectionHeader`)跟地名反向淡出,同一個名字不會同時出現兩次。全淡掉時不接滑鼠:鳥瞰時要拖群組或改名得先拉近到 25% 以上。
- 兩個地名撞到時大群組優先,小的那個不畫(地圖上擠不下的小鎮省略),不挪位置:挪開的小地名看起來像在標隔壁那一塊。代價是被省略的群組在鳥瞰時沒有名字,拉近一點就會出現。
- 地名放在群組「看得到的那一部分」的中央,上下讓開工具列:群組比視口大或只露出一角時名字才不會在螢幕外。整個群組都在畫面上時就是正中央。
- 圖釘標在 `updatedAt` 最新那張卡的中心,文字「你今天 / 昨天 / 上次在這裡寫了 N 張」,N = 同一天寫的、中心距離 1600 以內的卡。地名碰到圖釘頭會往下或往上挪一格,圖釘的膠囊自己找不撞地名的那一側。

**小地圖沒掛回去**:計畫寫「小地圖已經有了」,但 `Minimap.tsx` 2026-11-02 多米決定從畫面拿掉(App.tsx 有註解),元件還在、沒掛。這期沒有擅自掛回去,也沒加 M 快捷鍵(沒東西可以切)。要的話把 `<Minimap />` 掛回 App.tsx,再在 appHotkeys 加不帶修飾鍵的 M(目前沒有單鍵快捷鍵,不會撞)。

**效能**(5000 張 seed + 12 個群組 + 一根圖釘,無頭 Chromium、vsync 關,只換 src/canvas 與 SectionHeader 那幾支檔,前後交錯各三輪,pan 幀距 p50 中位數,ms):5% 8.6 → 7.7、12% 4.7 → 4.6、20% 8.0 → 8.4。輪與輪之間本身差 1ms 上下,三個都在噪音範圍內。張數與圖釘位置只在卡片或群組的 Map 換了才重算,平移時只有十幾次 fillText。

**何時推翻**:多米覺得地名太搶,把 `placeZoom.ts` 的兩個門檻往下調(例如 0.12 / 0.15);覺得偶遇卡多一步很煩,`openTimeMachine` 直接呼叫 `flyToEncounter` 就回到以前的行為。

---

## 2026-12-28 — 支援對話:設定裡直接寫訊息給多米

**做了什麼**:設定視窗多一個「支援對話」分頁(`src/app/support/`),清單、對話、回報新問題在同一格切換。照多米核可的設計稿,接官網 repo 的 `docs/支援對話-API.md`,代號 `ouji`。

**跟「不准背景自動送出卡片」不衝突**:送出的只有使用者自己打的字、附的圖和版本資訊,而且第一次要按同意。背景只會查「有沒有新回覆」,沒傳過訊息(沒有裝置代碼)的人連這個都不查,有測試鎖住。

**裝置代碼存在 app 資料夾的隔壁**(`…/tw.domi.cardbox.support/identity.txt`,由 `src-tauri/src/support.rs` 讀寫):

- 不放 `cardbox/`:會被雲端同步和搬家帶走,等於把身分抄出去
- 不放 localStorage:清 WebView2 資料就沒了
- 不放 `tw.domi.cardbox/`:Windows 解除安裝勾「刪除應用程式資料」會整包刪掉,2026-09-02 覆蓋安裝掉過資料
- 代價:官網下載版和 macOS 版移除藕記之後這個檔會留著,README 有寫要自己刪
- 商店版(MSIX)例外,照微軟文件、**未實機測**:`EntryPoint="Windows.FullTrustApplication"` 等同 `packagedClassicApp`,manifest 也沒關虛擬化,所以在 AppData 新建的檔會轉到套件私有位置,移除 app 時一起刪掉,裝回來就是新身分。1903 以後,真的 AppData 裡已有官網版的代碼檔就直接用那個,不轉向;1809 是寫入時複製一份到私有位置。出處:[打包後的桌面 app 怎麼跑](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes)、[Flexible virtualization](https://learn.microsoft.com/en-us/windows/msix/desktop/flexible-virtualization)、[Application 元素](https://learn.microsoft.com/en-us/uwp/schemas/appxpackage/uapmanifestschema/element-application)

**按鍵**:分頁開著時在 `document` 的 bubble 階段攔下所有按鍵,只放 Esc 過去。白板的全域快捷鍵都掛在 `window`,排在後面。不能只在輸入框上攔:按過的按鈕被換掉後焦點會掉到 body,那時按 Delete 會刪到白板上選取的卡。

**縮到最小時不輪詢**:拉一次訊息官網就當成讀過,人沒在看就不該拉。

**多開的旗標**:`windows` 套件加 `System_Profile`(讀 Windows build 號),沒有新套件。

**何時推翻**:官網改契約,或代碼要能跟著人換電腦時,重談存放位置。

---

## 2026-12-30 — 同步資料夾:資料留本機,雲端只放快照

**推翻** 2026-06-24 的 A 案(把資料夾直接指到雲端)與 2026-07-06「app 層不做仲裁」。多米核准,做法從 AI NOTE 的 `library_sync.py` 搬過來。

**原因**:`index.json` 是整檔覆寫,而且只在啟動時讀一次。兩台同時開著,後存的那台會把另一台新增的位置和連線蓋掉。

**怎麼做**(`src/persistence/sync*.ts`):

- 雲端資料夾裡是 `藕記同步/cardbox/<id>.zip`(跟匯出備份同格式)加 `<id>.json`(說明,zip 寫完才寫)。結尾沿用 `cardbox` 是因為 fs 權限只放行 `**/cardbox/**`,不用再開洞
- 每份快照記祖先,`syncDecide.ts` 靠它判斷。兩台都改過、沒有共同來源、這台資料忽然不見,一律問,不自動合併也不寫出
- 關窗時寫一份(最多等 20 秒),開著時有改過每 5 分鐘一份,每 60 秒與切回視窗時檢查一次。留 5 份,衝突時沒被選的永遠留著
- 快照直接從 store 打包,不讀磁碟。這次啟動有卡片讀不到時整個停止同步
- 進度記在 `$HOME/Topoi/cardbox/sync-state.json`,不跟著自訂資料夾走

**「有沒有改過」不算的東西**(`syncFingerprint.ts`):`updatedAt`、md 開頭的換行、沒有手動拉過的卡高。卡片光是被畫出來就會重量高度,算進去的話打開看一眼就變成改過。已知缺口:自動長高把下方卡片往下推的 y 仍然算改過,兩台字型不同時可能多問一次。

**embeddings 不同步**:可以重算,一份約 10MB。代價是第二台第一次載入後要在背景算一輪。

**搬家**:資料原本就在雲端資料夾的人,開同步時先複製回本機(含 `.versions/`),雲端那份不刪;家裡已有另一份就放到 `Topoi-<時間>`。

**順手修的**:`pruneBackups` 原本照整個資料夾名稱排序,`pre-restore-*` 永遠排在 `v*` 前面,已有 5 份升級備份時,剛做好的還原備份會馬上被刪。改成看尾巴的時間戳;同步前的備份(`pre-sync-*`)另外只留 1 份。

**開發用**:`VITE_TOPOI_HOME` 指到假的家目錄,`tauri dev` 就不會碰到真的筆記(只在 dev 有效)。

**何時推翻**:多米常遇到兩台都改過、選一份不夠用時,再做逐張卡合併。
