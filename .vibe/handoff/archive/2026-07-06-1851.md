# Handoff: Heptabase 對齊 UI 打磨大輪 — 聚焦模式 / 拖曳生卡 / 標籤選單 / 加 tag 效能

> 產出時間：2026-07-06 18:51
> 前一會話的最後狀態,給下一個會話接續用
> 工作區乾淨,8 個 commit 已進 master(9841c90 → 83ff389),準備 push

## ✅ 這次完成了什麼

（多米開 tauri:dev 邊用邊逐項回饋,一輪一輪修。全部 tsc 乾淨、vitest 47 過）

- 編輯聚焦模式:進編輯時周圍卡片 / 遠景色塊變暗、該卡「連出去」的線加亮(只 outgoing),退出復原
- 框選文字拖 BubbleMenu 左側六點把手到卡外 → **剪下**成新卡 + 自動連線,單次 Ctrl+Z 整組復原
- 修剪下失效 bug:退出編輯延到 setTimeout 0,否則 CardEditor 卸載 flush 用舊值覆寫(表現成只複製)
- 標籤選單 CardTagPicker(參考 Heptabase Manage tags):固定置中大版面 560px、↑↓ 選、Enter 套用、footer 顯卡片標題 + Select
- 點「管理標籤」會關掉卡片資訊面板(獨立 cardTagPickerStore,掛 App 根層)
- 修 tag 存不住 bug:開卡片資訊時 setEditing(null),否則活編輯器 flush 蓋掉外部加的 tag
- 卡片資訊面板去底部橫向捲軸(overflow-x:hidden)
- 設定加「新手上路」分頁(操作對照)+ 聯絡作者卡片(取代舊 footer 連結)
- Tag 庫搜尋(放大鏡)與新增(＋新增標籤 文字鈕)分清楚
- 純數字 tag 只認手動建立(tagStore 註冊過的);內文 #1 #2 不自動變 tag
- Tag 不再顯示在卡面,只在卡片資訊看得到
- **加 tag lag 修復(兩層)**:①內容變動後快照延遲 600ms 才排(debounce);②標籤選單 / 卡片選單開著時暫停快照佇列(menuBusy ref-count 閘門)
- 重要度視覺:試過「輕外框+陰影」,多米要改回原版灰階外框(維持原版)
- 收尾 commit:.codex/hooks.json 路徑改 Topoi、啟動器 bat 更名 Cardbox→Topoi

## 🚧 還沒做完 / 待決定

- **雲端同步「誰最新」→ 決定不做**。多米想通:資料夾既然指到雲端資料夾,存檔就即時上傳、開啟就已同步,新舊問題基本不存在(單人換機器)。收掉。若之後要做,見下方「關鍵決策」的 model B。
- 標籤選單寬度目前 560px,多米圖看起來想更寬(~660px)可再調;✓ 是否保留(Heptabase 沒有,但能看出哪些已套用)— 都是可微調項,等多米回饋。

## 📌 關鍵決策（這次定下來的,下次別再爭論）

- 拖曳生卡 = **剪下**(不是複製),來源那段消失 + 退出編輯 + 靠單次 Ctrl+Z 復原(多米拍板)
- 純數字 tag = 只認手動建立(註冊),內文數字不自動抓(多米拍板)
- tag 不上卡面,只在卡片資訊看(多米拍板)
- 重要度視覺 = 原版灰階外框(多米試過新版後選回舊版)
- 雲端同步 = 不在 app 層做仲裁,靠雲端資料夾自己同步(多米認同)。
  若未來要做,採 model B:資料放本機 + 開啟 pull / 關閉 push + 記住選擇 + 關前「雲端較新?」警告,last-writer-wins
- 加 tag 效能 = debounce 600ms + 面板開著暫停快照佇列,雙保險(多米建議後者)

## 📂 下個會話最重要的檔案

- src/card/editor/useSelectionDragOut.ts ← 拖曳生卡(剪下 + setTimeout 退編輯)
- src/card/editor/dragOutCard.ts + dragOutCard.test.ts ← 建卡資料層 + dragOutCut history
- src/card/CardTagPicker.tsx + cardTagPickerStore.ts ← 標籤選單(固定大版面)
- src/card/CardInfoPanel.tsx ← 卡片資訊(開啟退編輯、管理標籤按鈕)
- src/card/useCardSnapshot.ts + src/canvas/snapshotScheduler.ts ← 加 tag 效能兩層修復
- src/card/tags.ts ← 數字 tag 規則 + 快取清除(只數字變動才清)
- src/link/LinkRenderer.tsx / src/canvas/InfiniteCanvas.tsx / CanvasLayer.tsx ← 聚焦模式
- PROGRESS.md ← 進度(第三 / 四輪 UI 打磨已記);CLAUDE.md ← 專案鐵則(§5.2 保護檔清單)

## ⏭️ 下一步從哪繼續

1. 先讀這份 .vibe/HANDOFF.md
2. 多米會在 tauri:dev 驗這輪四件事:拖曳真的剪下、選 tag 開卡片資訊有存到、標籤選單大版面、連點 tag 不卡
3. 等他回饋:上面「還沒做完」的微調(選單寬度 / ✓),或新任務
4. 若他要做雲端同步 → 走 model B(見關鍵決策)

## ⚠️ 環境限制（重要,別浪費時間）

- **這台的瀏覽器自動預覽 proxy 連不上 dev server**(placeholder / chrome-error),UI 無法自動截圖驗。
  這是 07-05 就記錄的老問題。UI 改動一律靠:tsc + vitest + 多米自己開 tauri:dev 目視。別再花時間跟預覽搏鬥。
- 此環境無 cargo,tauri build 相關留給多米在他機器跑。

## 🗑️ 這次會話的雜訊（下次別重新討論）

- 「輕外框+陰影」重要度視覺:做了又改回原版,不用再提
- 純數字 tag 一度「全開放」(內文也抓),後改成「只認手動」— 最終版是只認手動
- 雲端同步討論很長,結論是「不做」,別再開這個題
- git 裡 .codex/hooks.json 與 .bat 的更名改動已 commit,不是遺留
