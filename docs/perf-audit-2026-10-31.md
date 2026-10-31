# 白板效能量測 2026-10-31

多米回報「有點卡卡的」。這份是用他實際的 51 張卡(讀 `~/Topoi/cardbox`,只進瀏覽器記憶體,沒寫回磁碟)在 Chromium 跑出來的數字,以及對應的改法。量測腳本在這次 session 的 scratchpad(`perf-probe2.mjs` / `perf-trace.mjs` / `perf-mount.mjs`),用 Playwright 開 1920×1080 視窗,相機停在上排密集區。

## 資料形狀

| 項目 | 數字 |
|---|---|
| 卡片數 | 51(平均 480 寬、709 高) |
| 有原文區(三格版位) | 38 張 |
| 問題集 | 1 張 |
| 最大一張 md | 3.9 KB,解析只要 0.2 ms |
| 每張卡 DOM 節點 | 中位數 90,最多 133 |
| 快照 / 語意 embedding | 卡數不到 300,快照不跑;embedding 在 Worker,沒碰主執行緒 |

## 每幀耗時(ms,螢幕 180 Hz 所以正常一幀 5.6)

| 情境 | p50 | p90 | 最慢 | 超過 20 ms 的幀 |
|---|---|---|---|---|
| 靜止 zoom 0.5 | 5.6 | 5.6 | 5.9 | 0 |
| 平移 zoom 0.5 | 5.6 | **15.9** | **28.9** | **7 / 120** |
| 平移 zoom 1.0 | 5.6 | 5.7 | 7.8 | 0 |
| 平移 zoom 0.3(全走 Canvas 層) | 5.6 | 5.8 | 6.9 | 0 |
| 滾輪縮放(真實 wheel 事件) | 5.6 | 6.9 | **37** | 4 / 150 |
| 縮放來回(store 直呼) | 5.7 | 11.8 | **61** | 4 / 120 |
| 中鍵拖平移 | 5.6 | 5.9 | 14 | 0 |
| 拖一張卡 | 5.5 | 6.0 | 20 | 1 |
| 三格筆記卡打 28 個字 | 5.6 | 5.8 | 9.3 | 0,沒有 long task |

DPR 2(4K 或 150% 縮放)再跑一次:平移 zoom 0.5 的 p50 從 5.6 變 11,其餘趨勢相同。

拿合成假卡(沒有原文區、內文短一半)跑同一套,所有情境都在 5-6 ms。所以是**內容形狀 + 中景縮放**把它推過線的,不是卡片數量。

## 歸因

用 Chrome trace 看 zoom 0.5 平移的慢幀:

- `FunctionCall`(rAF 裡的 JS,含 React 重繪)最慢 20.8 ms
- `UpdateLifecycle`(style / layout / paint)最慢 17.6 ms
- 光柵(`ThreadPool` / `GPUTask`)最慢 7 ms

同樣的平移在 zoom 1.0 全部都在 8 ms 以下。再拆:

### 1. 點陣底每幀整個視口重畫(主因)

`InfiniteCanvas.tsx` 的 `dotGridStyle` 把點陣畫在容器的 `background-image`,平移時每幀改 `backgroundPosition`,縮放時改 `backgroundSize`,瀏覽器每幀把整個視口的漸層底重新 paint。點的間距是 22 × zoom,zoom 0.5 時一個 tile 只有 11 px,1920×1080 要鋪 1.7 萬格;zoom 0.3 以下點陣淡出(`DOT_FADE_FROM`),所以 0.3 反而順。

A/B(只注入 CSS 關掉點陣,其餘不動):

| 情境 | 原本 p90 / 最慢 | 關點陣 p90 / 最慢 |
|---|---|---|
| 平移 zoom 0.5 | 15.9 / 28.9 | **9.0** / 27.4 |
| 縮放來回 | 11.8 / 61 | **10.1 / 36.7** |

點陣是 2026-10-30 `69c5eb4` 加的,跟「最近開始覺得卡」的時間對得上。

### 2. 卡片進出視口的 mount / unmount(慢幀的尖峰)

`useFoveaIds` 的進入半徑是視口 +200 px、離開 +600 px。平移時卡片一跨線就整張 mount(React 建 90 個節點 + layout + 首次光柵),量到一張約 4-5 ms;zoom 0.5 一屏有 18 張卡、世界移動速度又是 zoom 1 的兩倍,所以一幀常同時進兩三張。150 幀平移裡有 14 幀發生 mount 變動,這些幀最慢 22 ms,沒變動的幀最慢 16 ms(那 16 是點陣)。

### 3. 縮放時的重新光柵(次要,也最難根治)

縮放來回最慢的 61 ms 幀,trace 裡 `ThreadPool_RunTask` 33 ms + `GPUTask` 23 ms,是整層世界在新倍率重畫文字。中文字形光柵本來就貴,`will-change: transform` 已經在縮放期間掛著,能做的有限;關掉點陣後最慢降到 37。

### 已排除

逐項關掉再量,沒差或差在誤差內:卡片陰影、三格版位的兩個捲動框(`overflow:auto`)、毛玻璃 `backdrop-filter`、`.cardbox-card` 的 transition。打字路徑(含 `:has()` 選擇器一大堆的問題集 CSS、三個 MutationObserver 重量)沒有 long task,幀距正常。

## 建議改法(照投資報酬排)

### A. 點陣底搬到自己的圖層,平移不重畫(預估 p90 15.9 → 9)

動 `src/canvas/InfiniteCanvas.tsx`(canvas/ 要先問)。兩個做法擇一:

- **A1(建議)**:把點陣從容器 `background` 拿掉,放進 `CanvasLayer` 的 2D canvas 一起畫。它本來每幀就 clear 重畫,點陣用 `ctx.createPattern(離屏小 tile)` + 一次 `fillRect` 鋪滿,GPU 光柵一張 pattern 很便宜;zoom 改變時只要重做那張 tile。
- **A2**:保留 CSS,但點陣放在一個獨立的 `position:absolute; inset:-step` 的 div 上,`will-change: transform`,平移用 `transform: translate(camX mod step, camY mod step)` 而不是改 `backgroundPosition`,這樣平移只動合成器不 paint;縮放才改 `backgroundSize`。改動最小,但縮放時仍會重畫一次整層。

### B. 卡片 mount 不要擋住平移那一幀(預估砍掉 20 ms 以上的尖峰)

動 `src/canvas/InfiniteCanvas.tsx` + `useFoveaIds.ts`(要先問):

- `closeIds` 過一層 `useDeferredValue` 再拿去 render `<CardView>`。相機 transform 照常同步更新,新卡的 React render 變成低優先、可被切片的 transition,不會卡住平移。
- 進入 / 離開緩衝從 200 / 600 拉到 1000 / 1600(螢幕 px):卡片在還沒進視野前就先 mount 好,又不會一拖就被丟掉;51 張卡的 DOM 總量仍遠低於 300 cap,也還守 CLAUDE.md §3.1「視口內 + 緩衝區」的規矩。

### C. 可選:InfiniteCanvas 不要整包訂閱相機

`useCameraStore()` 沒帶 selector,平移每幀整個 `InfiniteCanvas` 跟它的 hook 鏈重跑,trace 裡平移期間 JS 平均每幀 2.3 ms。改成把世界層的 transform 用 ref 直接寫 DOM、元件只訂閱會影響結構的值(zoom tier 跨線、`isUnitZoom`),可以再省這 2 ms。這條是重構 canvas 核心,先做 A、B 看夠不夠,不夠再談。

### 不建議動的

- `HIGH_TIER_ZOOM_THRESHOLD` 從 0.4 拉到 0.6 可以讓 0.5 變順(全走 Canvas 層),但中景會少掉可互動的 DOM 卡,是體驗取捨,不當第一刀。
- 陰影、毛玻璃、三格捲動框:量過沒差,不要為了效能拿掉設計。

## 驗證方式

改完用同一支 `perf-probe2.mjs` 重跑,目標:平移 zoom 0.5 的 p90 回到 6 以下、超過 20 ms 的幀歸零;縮放最慢幀低於 40。桌面版(WebView2)再實機確認一次,這次量的是 Chromium,GPU 路徑相同但不是同一個程式。

## 改完之後(同日)

做了 A2(點陣改 transform 圖層)與 B3(每幀最多 mount 兩張)。被推翻的 A1 / B1 / B2 與理由見 DECISIONS.md 同日條目。

| 情境 | 改前 p90 / 最慢 / >20ms | 改後 p90 / 最慢 / >20ms |
|---|---|---|
| 平移 zoom 0.5 | 15.9 / 28.9 / 7 | **8-9.4 / 24-30 / 2** |
| 平移 zoom 1.0 | 5.7 / 7.8 / 0 | 5.7 / 10 / 0 |
| 縮放來回(store) | 11.8 / 61 / 4 | 9-13 / 58-63 / 4-5 |
| 滾輪縮放(真實) | 6.9 / 37 / 4 | 6.7-7.1 / 31-38 / 3 |
| 拖一張卡 | 6.0 / 20 / 1 | 6.0 / 9 / 0 |
| 打字 | 5.8 / 9.3 / 0 | 5.8-6.0 / 9.7 / 0 |

trace 再拆一次 zoom 0.5 平移:style/layout/paint 最慢從 17.6 降到 9ms,剩下的尖峰是 JS(mount 兩張卡約 10ms)。
縮放的最慢幀沒動,是整層世界在新倍率重畫中文字,DOM 白板的地板。

桌面版 WebView2 還沒實機驗。

## 再做 C(同日)

InfiniteCanvas 不再整包訂閱相機:世界層 transform 直接寫 DOM(`useWorldTransform`),視口 / DOM tier 計算搬到 rAF 裡(`useCanvasTiers`)。

| 情境 | 做完 A2+B3 | 再做 C |
|---|---|---|
| 平移 zoom 0.5 p90 / 最慢 / >20ms | 8-9.4 / 24-30 / 2 | 9.6-13 / 22-28 / 3-5 |
| 縮放來回 最慢 | 58-63 | **23-26** |
| 滾輪縮放 最慢 | 31-38 | **23-30** |
| 平移 zoom 0.5 rAF 內 JS 總量(120 幀) | 284ms | **131ms** |

平移 p90 在 9-13 之間跳是樣本雜訊(每次跑 mount 落在哪幾幀不同),JS 量確實減半;縮放是 C 的主要收穫。

