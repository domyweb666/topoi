# Handoff: 手感三批全做完並推上 origin;下一步是多米親手驗、決定幾個數字、再看要不要做零星四條

> 產出時間:2026-11-01 02:42
> 前一會話的最後狀態,給下一個會話接續用。詳細進度看 PROGRESS.md「目前階段」三段,決策看 DECISIONS.md 2026-11-01 三條,
> 整份手感清單在 docs/feel-audit-2026-10-31.md(開頭「進度」行寫了哪些做了、哪些沒排)。

## ✅ 這次完成了什麼
- 驗完第二批並正式提交(923a38a):十三項探針全過,Ctrl+D / 群組新卡 / AI 摘要卡補上入場動畫
- 做完第三批十二條並提交(c4abb9a):A5 Windows 觸控板雙指捲動改平移(設定頁可強制)、B2 拖卡 / 框選貼邊自動平移、
  D1 框選邊拖邊亮 + Shift 加選、C3 拖進群組框框亮、C4 多選整組吸附、C5 群組拖曳 rAF、D5 四角把手、D6 連線 hover + 右鍵選單、
  F3 摺疊高度動畫、G1 / G2 / G3 遠近景、3b 筆記卡遠景三格、A6 量過維持 200
- 修了一個 e2e 抓到的真 bug(11c4ce9):預覽狀態的原文格從 10-31 起就捲不動(原生 `<details>` 的 flex 排不到 body),
  App.css 加 `::details-content` 的 flex 規則;note-template 兩條過期測試跟上
- 探針全部進 repo(scripts/feel-probes/):verify-batch1/2/3.mjs、verify-note-tier.mjs(三格截圖)、perf-probe.mjs(關 vsync 量每幀工作量)、
  measure-note.mjs、measure-source-scroll.mjs。port 用 `TOPOI_PORT=xxxx` 指定
- 全部推上 origin/master(3678b55 → 11c4ce9),工作樹乾淨

## 🚧 還沒做完 / 待決定
- **多米還沒親手試過第二、三批的任何一條**。全部是無頭 Chromium 驗的,手感最終要在他的機器(180Hz、真卡、WebView2)上定
- 幾個數字等他用過再定(DECISIONS 各條「何時推翻」列了旋鈕):
  - 聚焦模式 0.55 / 350ms / 群組 0.6(第二批 E1,多米沒拍板過,照清單建議值做的)
  - A5 自動判斷若把他的滾輪判成觸控板(滾一格變平移):設定 → 快捷鍵分頁頂上「滾輪動作」切「一律縮放」;真的常誤判就把 `|deltaY| ≥ 50` 門檻降到 30
  - 飛行時長 240–420ms、滾輪平滑時間常數 50ms、B2 邊緣平移最快 14px/幀、G3 mount 預算下限 1
- 清單上沒排進任何一批的四條還沒動:B3 沒選取時方向鍵平移、C6 拖曳中鎖住滾輪縮放、C7 吸附線換藕荷實線(口味,看多米)、F4 小地圖視框扣側欄
- 10-31 perf audit 留的「桌面版 WebView2 實機驗」還沒做
- e2e 裡 batch-a A1 原本就紅(工具列 6 顆鈕測試寫 5),跟手感無關,沒碰

## 📌 關鍵決策(這次定下來的,下次別再爭論)
- 鏡頭動畫一律走 canvas/cameraAnimation.ts;跳卡入口走 app/canvasNav.jumpToCard(測試鉤子與小地圖拖曳例外)
- 滾輪:一格一格的輸入才平滑;無修飾鍵 wheel 的平移 / 縮放看事件(wheelIsPan),mac 一律平移;100% 磁鐵套在目標上
- 邊緣自動平移 helper 只管相機,位移補償各自做(useCardDrag / useCanvasTierPointer 用累積 panDx;useBoxSelect 起點記世界座標)
- 多選拖曳改「從起點算總位移、每幀補差額」,不再累加相對位移;整組當一個框吸附
- G3 每幀耗時用「rAF 到 setTimeout(0)」量,不用 rAF 到下一個 rAF(vsync 鎖著量不出便宜)
- A6 IDLE_MS 維持 200:探針量不出 200 跟 350 的差,不付「停手後晚 150ms 才銳利」的代價
- 幀時間要關 vsync 量(perf-probe.mjs 的 launch args);?seed= 超過 300 張會跑背景快照把最慢幀撐爆,量測用 250
- cardCanvasRenderer.ts 拆過了(常數 → cardCanvasStyles.ts,三格 → cardCanvasNote.ts),三檔都在 350 行以下
- Edit 工具對 CRLF 檔沒問題;Bash heredoc 裡的 python 字串會被吃掉反斜線跳脫(`\\n` 變真換行),多行替換用 Edit 工具,別用 heredoc python
- 這個 session 的 Browser pane 一樣是隱藏的,全部用 Playwright 無頭對 dev server 驗(5173 被舊 vite 佔著,開在 5174)

## 📂 下個會話最重要的檔案
- .vibe/HANDOFF.md(這份)
- docs/feel-audit-2026-10-31.md ← 清單本體;開頭「進度」行、B3 / C6 / C7 / F4 四條
- DECISIONS.md 最後三條(2026-11-01 第一、二、三批)← 每條末尾「何時推翻」就是旋鈕清單
- PROGRESS.md「目前階段」前三段
- scripts/feel-probes/README 沒有,各檔頭兩行就是用法;verify-batch3.mjs 是最新的範本
- src/canvas/useGestures.ts(wheelIsPan)、src/canvas/edgeAutoPan.ts、src/canvas/cardCanvasNote.ts、src/canvas/foveaIds.ts(遲滯 + 預算)

## ⏭️ 下一步從哪繼續
1. 讀這份,`git log --oneline -4` 看到 11c4ce9 在最上面、`git status` 乾淨
2. **先讓多米親手試**(這是真正的下一步,不是寫程式):`npm run dev` 開 `?seed=40`,或直接 `npm run tauri:dev` 用他的真卡,照
   docs/feel-audit 第二、三批每條的「驗收」走一遍。重點問他六件事:聚焦模式暗度與延遲、滾輪一格是縮放還是被判成平移、
   跳卡飛行快慢、拖到邊緣的平移速度、拉遠到 0.4 以下筆記卡三格像不像、摺疊動畫
3. 他說哪個數字不對就改那個旋鈕(位置在 DECISIONS「何時推翻」),改完跑對應的 verify-batch*.mjs 再 commit
4. 他點頭之後才考慮零星四條:C6 最簡單(onWheel 看到 body.cardbox-dragging 就 return)、F4 改用 canvasNav.visibleRect()、
   B3 跟 D3 共用 useCanvasKeyboard 的方向鍵 handler 用「有沒有選取」分流、C7 純口味先問
5. 想做 WebView2 實機幀時間:perf-probe.mjs 對 tauri:dev 連不上,得用 docs/perf-audit 的方式在桌面版開 devtools 錄 Performance

## 🗑️ 這次會話的雜訊(下次別重新討論)
- 60Hz 無頭 Chromium 的 rAF 每幀都量到 16.7,看不出工作量差異 → 已改關 vsync,別再用 vsync 版量
- G1 的「白塊 → 字」用 40 張假卡截圖看不出來(mount 太便宜),功能照清單做了,靠多米真卡目視
- A5 合成 WheelEvent 的 wheelDeltaY 不是 120 的倍數(是 deltaY 原值),所以判斷多補了 |deltaY| ≥ 50;探針與 e2e 不用改
- ?seed= 的假 placement 高度跟真內容差很多,第一次跳到沒 mount 過的卡置中會偏,真資料沒這問題
- 第一批探針「連送 20 個 3% 縮放」改用 pinch(ctrlKey)送,不是功能退步
