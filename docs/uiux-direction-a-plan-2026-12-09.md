# 方向 A「索引卡」實作計畫(2026-12-09)

設計稿:https://claude.ai/artifact/2c1ZTNYtRcsaiBHzKGzZ4d
研究與理由:docs/uiux-redesign-2026-12-09.md

多米 2026-12-09 選定方向 A。時光機偶遇卡不放火柴人。

分六期,每期做完能單獨用、單獨 commit。順序照「改了最有感、風險最低」排。

---

## 第 1 期:搜尋面板改兩欄

動到:`src/search/SearchBar.tsx`(255 行)、搜尋相關 CSS

- 結果分三組:標題符合、內文提到、意思接近。三組放在同一個清單,不用再切全文/語意。語意模型還沒載好時,第三組顯示「語意索引建立中」。
- 命中的字加底色
- 右欄預覽整張卡,下面附一張小地圖,標出這張卡在白板的位置
- 底部列出按鍵:↑↓ 選、Enter 飛過去、Tab 切組

SearchBar.tsx 加上預覽欄一定超過 400 行,所以先拆成 `SearchResults.tsx`、`SearchPreview.tsx`。

## 第 2 期:卡片資訊側欄合成一欄

動到:`src/card/CardInfoPanel.tsx`、`src/app/RightSidebar.tsx`、`RightPanelSwitch.tsx`

- 拿掉第二層分頁,把「被這些卡連到」「連出去」「標籤」排成一欄往下捲
- 新增兩區:
  - 附近的卡:用 rbush 查這張卡周圍的卡
  - 意思相近,還沒連起來:取 semantic.ts 的鄰居,扣掉已經連起來的卡,每列附「連起來」按鈕
- 側欄改成貼齊右邊,白板往左讓出空間,不再蓋住卡片

## 第 3 期:卡片版面(DOM 層)

動到:`src/card/CardView.tsx`(341 行)、卡片 CSS

- 標題和內文的距離縮到 10px,分隔線改成藕荷色細線
- 頁腳一列:標籤膠囊,加上「連進來 / 連出去」兩個數字,字級 12px
- 右上角印盧曼編號。沒有編號的卡不印。

CardView.tsx 已經 341 行,加頁腳會逼近 400 行,所以頁腳抽成 `CardFooter.tsx`。

## 第 4 期:卡片版面(Canvas 遠景層)⚠ 動到 src/canvas/

動到:`src/canvas/cardCanvasStyles.ts`、`cardCanvasNote.ts`、`cardCanvasBadges.ts`、`cardCanvasWayfinding.ts`

第 3 期改了 DOM 卡片的間距,canvas 必須畫出一樣的版面,否則 DOM 層和 canvas 層切換時,卡片內容會跳。這一期要做三件事:

- 改常數
- 補上盧曼編號的印章
- 跑 lod-profile,比對改前和改後的幀距(量法見 memory「LOD 效能量測方法」)

## 第 5 期:工具列與群組名

動到:`src/card/CardHeaderToolbar.tsx`、`src/section/SectionHeader.tsx`、`TopToolbar.tsx`、`BottomDock.tsx`

- 卡片工具列只在選取時浮出。圖示 14px,點擊區 28px。
- 群組名不再用實心膠囊,改成像寫在白板上的地名
- 按鈕依用途分兩區:上面放「找與探索」(搜尋、時光機、問 AI),下面放「建立與縮放」

## 第 6 期:時光機偶遇卡 + 鳥瞰地名

動到:`src/app/TimeMachineHud.tsx`、`timeMachine.ts`;鳥瞰的部分在 `src/canvas/`

- 時光機:翻到的卡先停在一張偶遇卡上,內容有幾天沒打開、在哪個群組、被幾張卡連到,還有一列語意建議。按鈕有飛過去看(Enter)、換一張(Space)、這張先別再翻到。卡上不放吉祥物。
- 鳥瞰:縮到 20% 以下時,群組名浮成地名並附張數,加上「你上次在這裡寫卡」的標記。小地圖已經有了(`Minimap.tsx`),不用另外做。

---

## 每期的驗證

- `npx tsc -p tsconfig.app.json`、`npx vitest run`
- 用 dev server 截圖,跟設計稿對照
- 第 4、6 期加跑 lod-profile 量幀距

## 不做

- 方向 B
- 深色主題的細部調整:只確認沒壞,不另外設計
- 資料模型不變:「這張先別再翻到」寫在 `card.metadata`,不新增欄位
