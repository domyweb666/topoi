# Handoff(UIUX 這條線):11-02 清單全做完並 push;剩多米實機看四件、深色插畫等他生圖

> 產出時間:2026-11-02 17:30
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫。
> 上一版在 `.vibe/handoff/archive/2026-11-02-1730-uiux.md`(再上一版 `2026-11-02-0113-uiux.md`)。
> 兩條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔。

## ✅ 這次完成了什麼(11-02,commit `0193aa9` 到 `39438fb`,已 push)

- 桌面版驗收清單 `.vibe/操作清單-UIUX待驗.md` 多米回報全部 OK;第三次審查第 6 條(小地圖自動收合)結案;`verify-batch4.mjs` 的小地圖段拿掉(`0193aa9`)
- 拖曳:e2e 四條改拖標題以外的塊(11-01 起第一行 H1 固定沒有把手)(`1a5d746`);拖到固定標題上方一律落在標題正下方(`ef15771`)
- `fsAdapter.ts` 392 → 241 行,index.json / embeddings.json 的快照與升級檢查拆到 `persistence/indexFile.ts`(`3450912`)
- 預覽也照三格貼合卡高(`card/splitHeight.ts` 跟編輯中共用算法,`SplitCardBody` 的 `usePreviewAutoFit`)。多米真資料 50 張預覽與編輯算的卡高一張不差(`e4d8b12`)
- 歡迎卡標題後的空行拿掉(`45457e6`)
- 深色下新手上路三張照片壓暗(它們是白桌面白卡的照片場景,做不成透明);深色版生圖提示詞(`4c688b1`)
- 對比主題之間切換不用重開視窗:`themeStore.forcedKey` 是四個系統色的指紋,視窗拿回焦點時重比(`674d911`)
- 問題集卡遠景:新檔 `canvas/cardCanvasQa.ts`,解析多 `question` / `subQuestion` 兩種行;第三格位置、標頭與進度條、編號圓章、答過的列淡底、答案卡小標籤(標題即時讀 store)。75% 倍率 DOM 與找路層每列差 2px 內(`f680abc`、`40d46e7`)
- 子問題拿掉「?」章(多米選),DOM 與遠景都只留細左線(`40d46e7`)
- 結構層滑過 / 選取一張卡,鄰居地標排第一、框成強調色(`landmarks.ts` 的 `focusNeighbors`)(`ef1865a`)
- app 圖示重畫:16 逐像素、32/24/20/44 用新的 `src/assets/brand/ouji-icon-small.svg`、48 以上沿用大圖;`node scripts/build-icons.mjs --preview <資料夾>` 重新產生(`3c16a8d`)
- 近景 canvas 的字對齊 DOM:基線照 CSS 半行距算(`cardCanvasStyles.fontBox` / `baselineIn`)、details 內文前後空行照 DOM 修掉、原文標題列 38.8 → 41.4。新探針 `scripts/feel-probes/near-text.mjs`,十塊字差 1px 內(`39438fb`)

驗證基準:tsc、eslint、vitest 265、e2e 58 全過;`lod-seam.mjs` 交界數字跟 11-02 早上一樣。

**11-02 晚上追加**:
- 拆檔(純搬家，行為不變):`cardCanvasWayfinding.ts` 386 → 236,標題的取法 / 斷行 / 量字 / 基線 / 畫字搬到新檔 `canvas/cardCanvasTitle.ts`(測試跟著改名 `cardCanvasTitle.test.ts`;`landmarks.ts`、`HoverTitle.tsx` 改從這裡 import)。`CanvasLayer.tsx` 350 → 127,每幀畫什麼搬到 `canvas/canvasLayerDraw.ts` 的 `drawCanvasLayer`,元件只留 rAF 排程與 store 訂閱。`lod-seam.mjs` 拆前拆後逐張一模一樣(「無法觀察主體，如何察覺？」字頂差 2px 是原本就有的)
- 新圖示換上(`9ba3801`):多米用 ChatGPT 生的藕片描成向量，三個 SVG 與 16 逐像素都換了;對照圖 `.uiux-win/05-設計代號/圖示參考/新圖示-工作列對照.png`。app 內 logo(`BrandLogo.tsx`、`ouji-mark.svg`)和 `tauri icon` 產的其他尺寸(Mac、開始功能表磚)還是舊藕片，問過多米要不要一起換、還沒回
- 完整卡片門檻改成設定值，預設 30%(設定 → 外觀 → 完整卡片);卡片窄到一行放不下兩個字只畫白卡片(約 7.5% 以下)。四種樣子與所有門檻整理在 `docs/縮放層級總表.md`;找路卡片標題最小字級同日降到 10px 對齊 30% 交界;兩個交界都加了過渡(完整 ↔ 找路 0.2 秒淡入淡出、找路 ↔ 白卡片跟著縮放淡);門檻預設改 50%;找路卡片的標題拉遠時放大(多米比過兩版選的,`cardCanvasTitle.titleOwnPx`);縮放中標題不重排、停手後才重排(`cardCanvasTitleBlock.ts`,探針 `title-zoom.mjs`),見 DECISIONS.md 同日最後三條,量測在 DECISIONS.md 同日最後一條
- 結構層拿掉(多米選):拉多遠都畫卡片裡的標題、灰線、全部連線，見 DECISIONS.md 同日最後一條。`landmarks.ts`、`cardGroupCache.ts` 刪了
- 舊的:圖示重生：多米要用 ChatGPT 重畫藕片(現在的正圓孔像膠卷盤)。參考圖 `.uiux-win/05-設計代號/圖示參考/`、提示詞 `app圖示生圖提示詞.md`。只請它畫透明底單色藕片，底與圓角由程式套

## 🚧 還沒做完 / 待決定

1. **新圖示**:已換上，等多米工作列實機看(深色工作列藕荷偏暗就換亮一階)。原本:等多米用 ChatGPT 生好 `ouji-mark-new.png`(可選 `ouji-mark-small-new.png`)放進 `.uiux-win/05-設計代號/圖示參考/`。接手:描成單色 SVG → 換 `ouji-app-icon-light.svg` / `-dark.svg`(深色藕片 #d4a5b8)、`ouji-icon-small.svg`、16 的 `PIXELS_16` 重畫 → `node scripts/build-icons.mjs --preview` 給多米看對照圖 → 他再上工作列實機看
2. **多米桌面版實機看三件**(`npm run tauri:dev`):
   - 卡高貼合後疊在一起的 6 組,多米說自己挪:選擇，有價值觀 / 人類天性第三定律;獲利為放棄一樣東西… / 跟他人打交道;消費者是唯一決定者 / 荒島;操縱者不會發生 / 產品不會自動銷售;擺脫運氣… / 服務價格取決於他人評價;從「別人的期待」到「我的判斷」 / 搭建信念的旅程
   - 對比主題水色 ↔ 夜空切換,拉遠的畫面有沒有跟著換色(只在無頭模擬過)
   - 子彈拖到標題上方會落在標題正下方
3. **深色版插畫**:等多米用 ChatGPT 生(提示詞在 `.uiux-win/05-設計代號/深色插畫提示詞.md`),生好接上深色換圖、拿掉 `theme-apple-illustrations.css` 的壓暗
4. **Store 版圖示 targetsize**:多米說暫時不碰(11-02),不用提
5. **鍵盤 B 方案**:跟多米用白話解釋過,他同意先不做
6. **拆檔**:剩 `cardCanvasRenderer.ts` 388 行，下次動先拆(`useGestures.ts` 343 也接近)
7. **另一條線要知道的事**(它回來時轉告):DOM 門檻不再是 0.75,改讀 `uiStore.fullCardZoom`(預設 0.3,遲滯 ±7%),結構層與地標刪了;找路層標題搬到 `cardCanvasTitle.ts`、CanvasLayer 的繪製搬到 `canvasLayerDraw.ts`;canvas 這兩天大改了字級(`cardCanvasStyles.ts`)、找路層標題跟 zoom 縮放、問題集卡模組(`cardCanvasQa.ts`)、鄰居地標、近景基線算法(`fontBox` / `baselineIn`,找路層標題也改用它)、`SRC_HEAD_H` 41.4、`SRC_BODY_PAD_TOP` 10、遠景解析修掉 details 前後空行

已知限制:
- 子問題縮排到第二層以上,遠景會差約 4px(照一層算)
- 答案卡小標籤一行放不下時,遠景不畫折到下一行的那幾顆(DOM 會折行,很少見)
- CI 沒掛 lint:tokens,本機 hook 被 `--no-verify` 繞過就沒人攔

## 📌 關鍵決策(定下來了,下次別再爭論)

- 強調色預設藕荷;`--ap-accent*` 是互動用、`--cb-accent*` 是品牌與卡片裡的東西
- 卡片整張白;白板卡字級 = 文章頁手機那組,放大編輯 = 電腦那組;標題維持微軟正黑體
- 第一行 H1 是固定標題:沒有拖曳把手,別的塊也不能放到它上面
- 預覽一律照三格貼合卡高(跟編輯中同一套),不再「點進去才對齊」
- 子問題只留細左線,沒有「?」章
- 鍵盤 B 方案先不做;卡片之間移動用 Ctrl + 方向鍵
- 右下角小地圖拿掉、時光機不做「回到原位」、選單刪除項目滑過淡紅
- 找路層不畫格子底色(原文格、問題模組都一樣),只畫灰線、圓章、標題
- 小尺寸 app 圖示(32 以下)沒有底的方塊

## 📂 下個會話最重要的檔案

- `DECISIONS.md` 最後幾條:11-02 的預覽貼合、問題模組、鄰居地標、近景字對齊
- `.uiux-win/審查紀錄.md` 最後兩段、`.uiux-win/05-設計代號/app圖示規格.md`
- `src/canvas/cardCanvasQa.ts`、`cardCanvasStyles.ts`(`fontBox` / `baselineIn`、問題列常數)、`cardMarkdownParse.ts`
- `src/card/splitHeight.ts`、`SplitCardBody.tsx`:預覽貼合卡高
- `scripts/feel-probes/near-text.mjs`(近景對齊)、`lod-seam.mjs`(找路層交界)、`scripts/build-icons.mjs`(圖示)

## ⏭️ 下一步從哪繼續

1. 讀這份
2. 問多米圖示生好沒(🚧 第 1 點)、三件實機看了沒(第 2 點);有問題照項目修
3. 沒回報的話可提議:拆 `cardCanvasRenderer.ts`

## 🗑️ 這次會話的雜訊(下次別重新討論)

- Edit 的 new_string 結尾空白會被吃掉(`'- '` 變 `'-'`);Bash heredoc 裡的 Python 會吃反斜線;這台的 `python3` 是空殼,要用 `python` 或 `node -`
- canvas 的 `fontBoundingBoxAscent` 是從當下 textBaseline 量起,一律走 `fontBox`(已記進記憶)
- 從頁面外 import `/src/...` 會拿到另一份沒初始化的模組:要用 `performance.getEntriesByType('resource')` 找 app 實際載入的網址
- 內建瀏覽器面板隱藏時 rAF 不跑,卡片掛不上 DOM;量 DOM 一律用 Playwright 腳本
- Playwright 的 webServer 會沿用已經開著的 4180 伺服器,驗證「改前改後」時先關掉自己開的 preview
- `locator.dblclick` 遇到比視窗高的卡會卡在「捲進畫面」,改用 `page.mouse.dblclick` 座標
