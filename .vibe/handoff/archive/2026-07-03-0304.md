# Handoff: 連線負載壓測落地 — 16k 條連線全場景守住 60fps,結論是不用優化

> 產出時間:2026-07-03 03:04
> 前一會話的最後狀態,給下一個會話接續用

## ✅ 這次完成了什麼(1 commit `63c9cd5`,已驗收)

- 補了「10000 卡效能驗證不含連線」的洞:fakeData 加 `?links=1` flag,
  生 ~1.6 萬條連線(1.5 條/卡鄰近互連 + 5 張 220 度樞紐卡)
- App 加 `window.__cardboxTest` 測試鉤子(**僅 `?seed=` 壓測模式掛上**):
  panToWorld / linkCount / timeAddLink
- 新增 `e2e/perf-links.spec.ts` 四場景壓測,全過:
  平移 16.7ms / 樞紐卡拖曳 16.9ms / 鳥瞰 12112 條 SVG 線 16.4ms / addLink 2.9ms
- 回歸驗證:perf-links 4 過 + smoke 13 過 1 skip + perf-10000 過,0 敗

## 🚧 還沒做完 / 待決定(全是舊項目,本會話零新增)

- **A2 block 拖曳 / A4 卡面 tag chip**:功能在重構中消失,測試標 skip — 等多米決定要不要重做
- **拖曳暫態層**(效能最後一塊):拖卡每幀仍複製整份 placements Map(10k 卡 ~0.57ms/幀)。
  多米桌面版覺得拖卡不順再做,架構級改動(動 canvas/ 要先問)
- **`npm run build` exit=127**:中文路徑 + vite build 既有環境問題,e2e 走 dev server。
  出正式版時再處理(候選解:搬英文路徑)

## 📌 關鍵決策(這次定下來的,下次別再爭論)

- **連線效能不做優化**:四場景實測全貼 vsync,依 §5.5「量出來卡才修」。
  候選的「linkStore 索引改增量更新」留到連線 5 萬條量級或 profile 顯示熱點再說
  (現況:每次 mutation O(全部連線) 重算索引 = 2.9ms,在 500ms 防抖路徑上不足一幀)
- 假資料連線**不預設開**(要 `?seed=N&links=1`):連線的 14px 隱形命中區會攔截
  「點空白處」,預設開會弄壞既有 e2e
- 已知取捨:兩端都在視口外、線身穿過視口的連線不會被畫(LinkRenderer 只畫
  「至少一端可見」的線)。多米沒抱怨就不動

## 📂 下個會話最重要的檔案

- `e2e/perf-links.spec.ts` ← 本次新增;懷疑連線效能直接跑這支
- `src/app/fakeData.ts` ← 連線生成邏輯(樞紐卡公式跟測試耦合,改要一起改)
- `src/app/App.tsx` initApp 內 `__cardboxTest` ← 測試鉤子,想加壓測探針往這掛
- `src/link/LinkRenderer.tsx` + `src/link/linkStore.ts` ← 連線渲染/索引架構(已讀透,註解齊全)
- `PROGRESS.md`「連線負載壓測(2026-07-03)」段 ← 本輪完整記錄

## ⏭️ 下一步從哪繼續

沒有進行中的殘留任務,本會話是乾淨收尾。下一步從 backlog 挑:

1. 先讀這份 HANDOFF.md
2. 問多米想做哪個:(a) A2/A4 要不要重做(skip 中的兩個功能)、
   (b) PROGRESS.md「下一步(可選 — 朝 Heptabase 進一步對齊)」清單、
   (c) 其他新需求
3. 動效能相關程式後的綠燈基準更新為:smoke + batch-b + perf-10000 + perf-panels + **perf-links**

## 🗑️ 這次會話的雜訊(下次別重新討論)

- perf-links 首跑三紅是時序問題(evaluate 跑在 initApp 掛鉤子之前),
  已用 `waitForFunction` 等鉤子解掉,不是程式壞
- headless 的 frame median 貼 16.7ms 是 vsync 鎖定,不是「剛好快掉幀」
- 從 scratchpad 跑 node script 找不到專案 node_modules,
  解法:`node --input-type=module - < script`,cwd 在專案內
