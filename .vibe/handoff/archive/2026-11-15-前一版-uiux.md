# Handoff(UIUX 這條線):桌面設計系統前三步做完、Artifact 建好、圖示換 v3、紅綠收斂;兩邊都沒 push

> 產出時間:2026-11-14 21:24
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫。
> 上一版(11-02 寫、11-03 補過)存在 `.vibe/handoff/archive/2026-11-03-uiux-前一版.md`。
> 多條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔。`LibraryTile.tsx`、`SearchBar.tsx`、`src/card/markdown/readable*`、`scripts/demo-video/` 是別的會話的,不要碰。

## ✅ 這次完成了什麼(11-14)

藕記(`E:\Topoi`,master 領先 origin 5 個 commit):
- 寫設計系統計畫 `.uiux-win/05-設計代號/設計系統計畫.md`,五步(`0894d84`、`e785e33`)
- 第二步:代號改從 `src/design/` 讀(domy-design 產生、`scripts/sync-design.mjs` 複製),canvasPalette 改讀 `desktopTokens`,畫面零變化(`1b83f33`)
- 第三步:CSS 732 處間距、圓角、陰影、轉場時間換代號,卡片內容一起改,canvas 常數跟著改;`check-tokens` 加擋圓角與陰影(`2751d58`)
- app 圖示換成 v3(`icons-v3-flat/ouJi-round.svg` 套圓角 228),所有尺寸單一來源;紅色換赭紅 `#9c4a42`、成功綠 `#4d7556`(`e8d4b98`)

domy-design(`E:\domy-design`,main 領先 origin 5 個 commit,標籤 v1.2.0–v1.4.0 也沒推):
- 新增桌面層 `tokens/desktop.json` → `npm run build:css` 產 `css/domy-desktop*.css`、`ts/desktopTokens.ts`,測試含對比與同步
- README「桌面 App 怎麼用」:接法、新產品色、CLAUDE.md 五條規矩、給其他專案貼的提示詞(`c551d0b`)

設計系統 Artifact:https://claude.ai/artifact/MGsj7dBeqp8CYdurayY2TJ(Design System 類型,私人)。代號 43 色淺深兩套、10 個元件靜態預覽、35 圖示、3 標誌、封面。

## 🚧 還沒做完 / 待決定

1. **push**:兩個 repo 都沒推(含 domy-design 的 tag)。等多米說推
2. **第四步元件**:藕記按鈕 13 種寫法、選單 / 對話框 10 種,還沒收成 `src/ui/` 共用元件;要先列對照表給多米選留幾種。App.css 仍 4994 行(400 行規定),拆檔計畫要先給多米看
3. **第五步規格頁**:dev 模式 `/design` 頁沒做,先用 Artifact 代替
4. **TSX inline style**:還有 48 處寫死間距 / 圓角、4 處寫死陰影,`check-tokens` 目前只擋 TSX 的色碼與字級
5. **待多米決定**:
   - app 圖示底色 `#8A1F5E` 跟介面藕荷 `#8b5a71` 不同;工具列 logo(`ouji-mark.svg`)還是舊藕片。要不要統一
   - Mac Dock 上滿版圓角方塊比別的 app 大一圈(Mac 慣例四周留白),要不要另做 Mac 版
6. **沒驗到的**:Artifact 頁面長相(瀏覽器面板沒登入 claude.ai,多米自己看過四張截圖);一般卡、問題集卡的 canvas 常數是照 CSS 推的(真實資料只有筆記卡)
7. `src/canvas/cameraAnimation.ts`、`cardCanvasStyles.ts` 註解還寫「theme-apple.css 的 --ap-spring / --ap-font」,canvas 檔改註解也要先問

## 📌 關鍵決策(這次定下來的)

- 數值放 domy-design 的桌面層,藕記用複製(不裝套件,CI 不用私人 repo 權限);中性色保留藕記現值,不跟手機統一
- 間距 2/4/6/8/10/12/16/20/24/32、圓角 4/6/8/12/full、轉場 120/160/240;不在階梯上的取最近一階、一樣近往大的收;卡片內容一起改
- 陰影四階 card / float / menu / modal + ring。白板卡片平常 float、滑過與抓起來 menu(保留 11-02 加深)
- 能復原的動作不跳確認框,做完給「復原」toast;確認框標題寫名詞、問句放內文
- 危險色赭紅(玫瑰紅太像藕荷主要按鈕);成功綠收斂後解掉白字對比問題
- 元件只放藕記,兩款桌面 app 都用才搬進 domy-design
- 細節都在 `DECISIONS.md` 11-14 的四條

## 📂 下個會話最重要的檔案

- `.uiux-win/05-設計代號/設計系統計畫.md` ← 五步現況
- `.uiux-win/05-設計代號/第三步對照表.md` ← 第三步規則與量測
- `.uiux-win/05-設計代號/app圖示規格.md` ← 圖示怎麼重產(頂端 11-14 段)
- `E:\domy-design\README.md`、`tokens/desktop.json`
- `scripts/sync-design.mjs`、`scripts/check-tokens.mjs`、`scripts/build-icons.mjs`
- `src/app/App.css`(第四步要拆的對象)

## ⏭️ 下一步從哪繼續

1. 先問多米要不要 push 兩個 repo(domy-design 記得 `git push --tags`)
2. 要做第四步的話:盤點按鈕類 class(`grep -oE "^\.[a-z0-9-]*(btn|button)[a-z0-9-]*" src/app/*.css`),每種截一張實際長相,列成「留 / 併進哪種」對照表給多米選,不要直接動手
3. 改設計代號的流程:改 `E:\domy-design\tokens\desktop.json` → 那邊 `npm run build && npm run verify` → 藕記 `node scripts/sync-design.mjs` → 改了 Artifact 也要同步(做法在記憶 `domy-desktop-design-system.md`)

## 🗑️ 這次會話的雜訊(下次別重新討論)

- 整張圖逐像素比 canvas 與 DOM 在 50% 沒意義(canvas 畫灰線、DOM 畫字),交界只看 `lod-seam.mjs` 的標題比對
- `icon_lab.py` 這台沒有,小尺寸用 sharp 縮圖放大看
- Bash heredoc 會吃反斜線(`\d`、`` \` ``),含反斜線的修改寫成腳本檔再跑
