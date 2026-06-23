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

## 決策模板(新決策請照這個格式寫)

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
