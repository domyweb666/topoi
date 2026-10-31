# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-11-01 06:10,找路層第 1、2 期做完並提交)

多米拿三張截圖(外景色塊、中景、近景)問白板遠中近三層合不合理、幾千張卡時卡片與連線怎麼顯示。
分析寫成 docs/lod-redesign-2026-11-01.md(五期),第 1、2 期已完成,各一個 commit:

- `00bb1f9` 第 1 期:zoom 低於 DOM 門檻的 canvas 層改成地圖式畫法,標題固定 12px、內文換灰線。
- `53f9527` 第 2 期:DOM 門檻 0.42 → 0.75(遲滯 0.72 / 0.78)、找路層連線改畫 canvas、角標、雙擊 / Enter 飛到 zoom 1 再編輯。

兩個 commit 都在本機 master,**沒有 push**。驗證基準:tsc 0 錯、eslint(src/canvas、src/link)乾淨、vitest 220 全綠。
數字全在 DECISIONS.md 同日最後兩條,摘要:多米真資料 50 張縮放最慢幀 86 → 18ms;5000 張加 8600 條線的鳥瞰平移 184 → 22ms。

同一個 checkout 這段時間還有另一個會話在做 UI 統一(commit `6f14973`、`7b9ff42`),它可能還會繼續改。
提交時只 `git add` 自己的檔案,不要 `git add -A`。

## 等多米決定的事

1. 第 3 期:刪掉整套快照管線(cardSnapshotCache / snapshotScheduler / snapshotPolicy / snapshotProgressStore /
   SnapshotPreloader / useCardSnapshot、modern-screenshot 與 html-to-image 兩個依賴、fsAdapter 的 snapshots 讀寫、
   啟動時清 cardbox/snapshots/),加回 `.cardbox-card` 的 `contain`。這推翻 2026-05-11「snap 預設長存」,多米在第一輪對話還沒點頭。
   現在快照只服務 0.72–0.8 之間還沒 mount 的卡,是死重量;seed ≥ 300 時背景烤圖還會造成 700–900ms 的幀。
2. 第 4 期:鳥瞰地標(連入最多的 30 張保留標題、貪婪去重疊)、鳥瞰只畫跨群組連線(設計文件決策第 4 條,可做成設定)、懸停顯示標題。
3. 12px 標題在 Windows DPR 1 的螢幕夠不夠粗,多米還沒實機看。偏細就改 `src/canvas/cardCanvasWayfinding.ts` 的 `TITLE_PX` 為 13,`TITLE_LINE_H` 跟著改。
4. `?lodold=1` 對照開關(`WAYFINDING_OFF`)要留多久。

## 做到一半、下個會話先接的小事

- 交界處標題位置差十幾 px:zoom 0.7(canvas)標題貼頂,0.8(DOM)標題在工具列下方,字級一樣、位置不一樣。
  改法在 `cardCanvasWayfinding.ts` 的 `drawCardWayfinding`:`padT = clamp((headerH + TITLE_PAD_TOP) × zoom, 4, 8)` 的上限 8 放開
  (跟著幾何位置走,上限給 48 就夠),`padL` 的上限 10 同理放到 24;色帶高度公式已經會取「幾何」與「標題需要」的大者,不用動。
  順手把標題帶卡的標題字重 600 改 700 對齊 DOM 的 h1,`TITLE_LINE_H` 15 → 19(12 × 1.6)。
  改完跑 `ZOOMS=0.7,0.8 node scripts/feel-probes/lod-real-shots.mjs seam`,兩張圖的標題要在同一個位置。
- 鳥瞰 5000 張還有 22ms(色塊約 9、連線約 13):`CanvasLayer.tsx` 的色塊可以照顏色批成一條 path 一次 fill、一次 stroke
  (鳥瞰時卡片沒內容,順序無所謂),只對 `sw < 40` 的卡做。
- `scripts/feel-probes/verify-batch3.mjs` 的 boxSelectLive 紅了(tierHysteresis 已改成新門檻、綠)。可能原因:它用 elementFromPoint
  找「空白處」,只認 `.cardbox-canvas`;門檻上移後 canvas 卡在 DOM 看起來也是空白,起手點落在卡上就變成拖卡而不是框選。
  先跑一次看 `midSelected`,是這個原因就改探針找點的方式(避開 rbush 命中的位置),不是就要查 `useCanvasTierPointer` / `useBoxSelect`。
- `verify-tier.mjs` 的「0.41 第一幀 canvas 對 DOM」從 G2 遲滯之後就不成立,還沒改。

## 關鍵決策(這兩期定下來的,別再爭)

- 三層保留,畫法改成地圖式:框、底色、色帶照 zoom 等比縮;標題固定螢幕字級;內文灰線。
- DOM 層從 0.75 起(字讀得到才掛 DOM);找路層的卡靠 `useCanvasTierPointer` 互動(拖、選、Alt 拉線、雙擊飛入),沒有 hover 工具列與 resize 把手。
- 找路層的連線不能點、不能右鍵;要操作就拉近。
- 找路層不貼快照。

## 重要檔案

- docs/lod-redesign-2026-11-01.md:整體分析與五期計畫。
- src/canvas/cardCanvasWayfinding.ts、cardCanvasGreek.ts、cardCanvasBadges.ts、linkCanvas.ts:找路層。
- src/canvas/foveaIds.ts:門檻與遲滯(`highTierAt`)。
- src/link/linkGeometry.ts:SVG 與 canvas 共用的連線幾何。
- scripts/feel-probes/lod-*.mjs:lod-shots(seed 截圖)、lod-perf(seed 幀時間)、lod-real-shots / lod-real-perf(多米真資料,只進瀏覽器記憶體)、
  lod-dblclick。先 `npm run dev`,port 不是 5173 就 `TOPOI_PORT=xxxx`;`TOPOI_QUERY='&lodold=1'` 走舊畫法、`'&links=1'` 加連線;`ZOOMS=` 換倍率。

## 下一步從哪繼續

1. 讀這份,再讀 DECISIONS.md 最後兩條(找路層第 1、2 期)。
2. 問多米要不要做第 3 期(刪快照)。沒拍板之前先做「做到一半的小事」第一條(交界處標題位置),半小時內的事。
3. 任何動 `src/canvas/` 的改動照 CLAUDE.md 5.2 先問;量效能用 lod-perf / lod-real-perf 的 pan 幀距,
   不要看 HUD 的 draw ms(相機一跳之後是冷啟動的 EMA,會高好幾倍)。

## 這次的雜訊(別再踩)

- HUD 的 draw EMA 在相機跳躍後被第一幀(layoutCard 逐字斷行)拉高,曾經嚇出 44ms,穩態只有 3ms。
- seed 卡 280 寬、全是標題帶卡;多米真資料 480 寬三格筆記卡,兩者行為差很多,結論要用真資料確認。
- 另一個會話同時在跑 dev server(5173),這邊的開在 5177;機器有別的會話時幀時間噪音大,每組跑 2–3 輪取中位數。
- 設計文件估鳥瞰 7ms 是低估,實測 22ms,主因是連線。
