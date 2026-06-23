# Handoff: 5000 卡效能優化(快照瘦身 / 磁碟 GC / tag 快取根治)+ vitest 設定,已 commit + push

> 產出時間:2026-06-24 05:01
> 前一會話的最後狀態,給下一個會話接續用

## ✅ 這次完成了什麼
- 快照拍攝 dpr 從 2 降為固定 1(只在 zoom<0.5 顯示,dpr 1 已足夠),記憶體/磁碟省 4 倍 — `src/card/useCardSnapshot.ts`
- 新增開機磁碟孤兒快照 GC:卡片已不存在的整個 snapshot 資料夾刪掉 — `src/app/App.tsx` + `adapter.deleteSnapshotsByCard`(`storageAdapter.ts` / `fsAdapter.ts`)
- tag 快取根治:`extractTags` 拆成 md-key 與 `cardId@updatedAt`-key 兩層,canvas 繪圖迴圈與 CardView 改用後者 — `src/card/tags.ts` / `CanvasLayer.tsx` / `CardView.tsx`
- 新增 `vitest.config.ts`,限定 include 到 src、排除 e2e,vitest 不再誤抓 Playwright 測試
- 已驗證:`npx tsc -b` 通過、`npx vitest run` 20/20 全過
- 已 commit 兩包(f923b32 perf、e1418a3 test)並 push 到 origin/master

> 註:工作區原本還混著 5/13 Codex 未提交的優化(SnapshotPreloader 並行 4→2 + idle、cardSnapshotCache MAX 2000→1000 + close()、CanvasLayer 監聽器不重建),這次一併提交進 f923b32。

## 🚧 還沒做完 / 待決定
- **快照 resize 失效**:snap key 仍含 width/height,拉卡片大小就重拍。可做「resize 先縮放舊快照、idle 才重拍」(尚未做)
- **連線多了 SVG 會變瓶頸**:`src/link/LinkRenderer.tsx` 目前全 SVG;未來普通 link 改 Canvas 畫,只有 hover/selected/draft 留 SVG hit target(尚未做)
- **大魔王 modern-screenshot**:快照靠 DOM 截圖,並行只能開 2;長線評估改 OffscreenCanvas 自繪(`cardCanvasRenderer.ts` 已有 canvas markdown 渲染器可複用)。大改,動前先問人類

## 📌 關鍵決策(這次定下來的,下次別再爭論)
- 不換 WebGL / Pixi / tldraw,維持自寫 DOM + Canvas 2D 四層 LOD + 單張 Slate 編輯器(符合 CLAUDE.md)
- 快照只服務 medium tier(0.2≤zoom<0.5),所以 dpr 固定 1 即可,不隨當下 zoom 動態調
- tag 熱路徑用 cardId@updatedAt 當 key(短而穩定、不被 md 快取容量互洗);非熱路徑(側欄/清單)維持 md-key 的 `extractTags`
- 單人專案,直接 commit + push master,不開 feature branch

## 📂 下個會話最重要的檔案
- `src/canvas/CanvasLayer.tsx` ← 三層 tier 繪圖主迴圈(改動要先問,屬 CLAUDE.md 5.2 清單)
- `src/canvas/cardSnapshotCache.ts` ← 快照記憶體/磁碟兩層快取
- `src/card/useCardSnapshot.ts` ← 快照拍攝(dpr 在這)
- `src/canvas/useFoveaIds.ts` ← DOM cap 300 + hysteresis
- `src/card/tags.ts` ← 本次新增 extractCardTags
- `CLAUDE.md` 5.2 ← 動 canvas/ 與資料模型前必須先問人類

## ⏭️ 下一步從哪繼續
1. 先讀這份 `.vibe/HANDOFF.md`
2. 若要繼續效能:從上面「還沒做完」三項挑一,**首推 tag 快取做完後實機驗證**——用 `?seed=5000` 開 5000 假卡,開 tag 篩選 + 拖拉,確認不卡(這輪只跑了 tsc/單元測試,尚未實機 profile)
3. 若要做「快照 resize 不重拍」那刀:動的是 `useCardSnapshot.ts` 的 snap key 與 `CanvasLayer.tsx` 的 drawImage 縮放,屬 canvas/ 範圍,動前先跟人類確認

## 🗑️ 這次會話的雜訊(下次別重新討論)
- vitest 為何不能 import 'vitest/config':因為它是 npx 臨時跑、沒裝進 node_modules,已用「export 純物件」解決,別再回頭試 import
- 順帶發現但未處理(留給人類決定):① vitest 沒列進 devDependencies、也沒 happy-dom,碰 DOM 的測試跑不了;② `vite.config.js` 與 `vite.config.ts` 兩份並存,`.js` 會蓋掉 `.ts`(dev 時 .ts 是死檔);③ `dist-test*/`、`dev-server.pid`、`vite.config.ts.bak`、`.codex/`、`AGENTS.md` 還沒進 .gitignore
