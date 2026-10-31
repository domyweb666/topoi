# Handoff: 手感第一批做完並 commit;第二批程式寫完、還沒驗

> 產出時間:2026-11-01 01:50
> 前一會話的最後狀態,給下一個會話接續用。詳細進度看 PROGRESS.md,決策看 DECISIONS.md 2026-11-01 那條,
> 整份手感清單在 docs/feel-audit-2026-10-31.md。

## ✅ 這次完成了什麼
- 寫了手感審查清單 docs/feel-audit-2026-10-31.md(三十多條、分三批,四件事用 `?seed=40` 實測確認),commit d317a53
- 第一批做完並驗過,commit c820806:zoom 的 0.01 量化拿掉 + 100% 磁鐵、編輯中卡片上滾輪捲不動就放給白板、
  中景 canvas 字級照量到的數字對齊(新檔 src/canvas/cardHeaderH.ts)、Ctrl+Enter 只留 appHotkeys 一處、
  放手座標取整(src/card/roundPlacements.ts)、浮動格式列中文、右鍵選單從游標角長出、工具列鈕按下回饋。
  tsc / eslint / vitest / smoke e2e 全過,每一條用 Playwright 無頭對 dev server 實測
- 第二批的程式全部寫完(清單在下一節),tsc 0 錯、eslint 0 錯、vitest 191 過。
  瀏覽器還沒驗、smoke e2e 沒跑、DECISIONS / PROGRESS 沒寫。先用一筆 WIP commit 保在本機 master(git log 最上面那筆)
- 三支 Playwright 無頭探針搬進 repo:scripts/feel-probes/(measure.mjs 量 DOM computed style、verify-batch1.mjs、
  verify-tier.mjs)。先 `npm run dev` 把 5173 開著,再 `node scripts/feel-probes/verify-batch1.mjs`;截圖落在 %TEMP%/topoi-feel-probes

## 🚧 第二批寫了什麼、還沒驗什麼
程式(全部還沒在瀏覽器驗過):
- 鏡頭飛行 src/canvas/cameraAnimation.ts:`animateCameraTo`(bezier 同 --ap-spring,zoom 對數插值,時長照距離 240–420ms,
  prefers-reduced-motion 直接到位)、`smoothZoomBy`(一格滾輪走時間常數 50ms 的逼近,100% 磁鐵套在目標上)、
  `cancelCameraAnimation`(滾輪 / 平移 / 小地圖拖曳一來就讓路)
- 九個跳卡入口統一走 src/app/canvasNav.ts 的 `jumpToCard`(可見白板中心 + 動畫):SearchBar(上下鍵預覽 160ms)、
  Minimap 點一下(拖曳仍即時,flushJump 先 cancel)、src/card/jumpToCard.ts(chip)、LibraryTile、RightSidebar、TagLibraryPane、
  CardInfoPanel、ai/ChatBubble、ai/LinkSuggestPanel(peek 只看不編);timeMachine 本來就走 canvasNav
- 鍵盤縮放 src/app/appHotkeys.ts:Ctrl+= / Ctrl+- 一步 1.25、Ctrl+0 回 100%、Shift+1 整板、Shift+2 選取範圍(沒選取退回整板);
  ZoomControl 三顆鈕改走 canvasNav 的 `zoomAroundCenter` / `zoomTo`(180ms)
- 空白鍵 + 左鍵拖曳平移 src/canvas/useGestures.ts:window keydown 記 spaceHeld,容器 capture 階段的 pointerdown 接手並
  stopImmediatePropagation(框選、遠景拖卡、卡片拖曳都收不到),壓在卡片上也平移;游標靠 body 的 .cardbox-space-pan /
  .cardbox-panning 兩個 class(App.css,接在 body.cardbox-block-dragging 後面)
- src/canvas/useCanvasKeyboard.ts 整個重寫:Esc 分兩層(編輯中 → 退出並把那張卡留在選取;沒編輯 → 清拖線 / 連線選取 / 多選)、
  Enter 恰好選一張 → 進編輯(摺疊的先展開)、方向鍵微移(src/canvas/nudgeSelection.ts,1px / Shift 22px,400ms 合併成一筆
  movePlacements,useCardDrag 開拖前 `flushNudgeHistory`)、Ctrl+D 複製(src/card/duplicateCards.ts,往右下 +24,不抄 AI 溯源欄位,
  history 新 kind `addCards`,historyStore 多了 export 的 `syncWikilinks`)、Ctrl+A 選視口內(canvasNav.visibleCardIds)
- 拖曳陰影:CardView 加 `is-dragging` class,theme-apple.css 補陰影,沒加 scale
- 新卡入場:src/card/newCardFlash.ts + CardView `is-new` + keyframes cardbox-card-in(theme-apple.css)。已接 createCard、
  卡片庫拖進白板(InfiniteCanvas.onCanvasDrop)、框選拖出生卡(dragOutCard)。沒接的兩處:SectionContextMenu.newCardInside
  (第 84 行 addCard 之後)、ai/summarize.spawnAiCard(第 44 行 addCard 之後)
- 聚焦模式調淡、延遲:App.css 0.28 → 0.55、350ms 後才暗、退出 180ms 亮回來;群組 0.4 → 0.6;CanvasLayer 同一組數字。
  清單上這條寫「多米先說要不要」,多米只說「做第二批」,我照建議值做了;多米不喜歡就把這三個數字改回去
- ShortcutsSettings / GettingStartedSettings 補了新快捷鍵的列

還沒做(順序就是下一步):
1. 瀏覽器驗證每一條,寫 scripts/feel-probes/verify-batch2.mjs(照 verify-batch1.mjs 的寫法)。要驗什麼見「下一步」
2. `npx playwright test e2e/smoke.spec.ts`(會先 build,約兩分鐘)。搜尋 Enter、Esc、minimap 那幾條最可能受影響
3. 接剩下兩個 flash 入口
4. DECISIONS.md 補 2026-11-01「手感第二批」條目(照第一批那條的格式:做了什麼、選項、代價、驗證、何時推翻)、
   PROGRESS.md 目前階段補一段、docs/feel-audit 開頭的「進度」行加第二批
5. 把 WIP commit 換成正式的 `ux: 手感第二批:…`(沒 push 過,`git commit --amend` 可以,再疊一筆也行)

## 📌 關鍵決策(這次定下來的,下次別再爭論)
- 鏡頭動畫一律走 cameraAnimation.ts;新入口不要再直接 setCamera / panToWorld(測試鉤子 `__cardboxTest.panToWorld` 跟小地圖拖曳例外)
- 滾輪平滑只對「一格一格」的輸入(deltaMode ≠ 0 或 |deltaY| ≥ 50);觸控板、pinch 的連續 delta 照舊每幀直接套
- 100% 磁鐵:一步跨過 1 就停在 1,從 1 出發的下一步照常離開;cameraStore 的 `crossesUnit` 跟 smoothZoomBy 共用
- Esc 兩層、Enter 進編輯、方向鍵微移、Ctrl+D / Ctrl+A 都放 useCanvasKeyboard;縮放快捷鍵放 appHotkeys
- 焦點在卡片根節點上時 ← → 仍是「進工具列」(2026-10-31 的鍵盤路),只有 ↑ ↓ 微移;刻意留的,要改先問多米
- Ctrl+A 只選視口內,不選整板
- 第一批:量化拿掉選「整個拿掉只留浮點清理」,沒選「累積被退回的 factor」,理由在 DECISIONS
- cardCanvasRenderer.ts 396 行貼著上限:再動它之前先把 STYLES / padding / prefix 常數拆成 cardCanvasStyles.ts

## 📂 下個會話最重要的檔案
- .vibe/HANDOFF.md(這份)
- docs/feel-audit-2026-10-31.md ← 整份清單,第二、三批的條目與驗收條件都在裡面
- DECISIONS.md 最後一條(2026-11-01 第一批)← 第二批的條目照這個格式寫
- src/canvas/cameraAnimation.ts、src/app/canvasNav.ts、src/canvas/useGestures.ts、src/canvas/useCanvasKeyboard.ts ← 第二批主體
- scripts/feel-probes/verify-batch1.mjs ← 無頭驗證的範本(dispatch wheel、真實滑鼠拖曳、讀 style / class)

## ⏭️ 下一步從哪繼續
1. 讀這份,`git log --oneline -4` 看到最上面那筆 WIP
2. 開 dev server(5173),跑 `node scripts/feel-probes/verify-batch1.mjs`,確認第一批沒被第二批弄壞
3. 寫 scripts/feel-probes/verify-batch2.mjs,逐項驗:
   - 搜尋 Enter 跳卡:相機不是一幀到位(第一幀的 zoom / x 介於起點終點之間),300–450ms 後等於目標,editing 已經是那張卡
   - 一格滾輪:下一幀 zoom 在起點與目標之間,200ms 後等於目標;從 0.93 滾一格停在 1,再一格 1.1618
   - 按住 Space 在空白處與卡片上拖:相機動、卡片沒動、body 有 cardbox-space-pan;放開 Space class 消失
   - 點卡進編輯後 Esc:editing 清掉、那張卡在 selectedIds;再 Esc 清空
   - 框選一張後 Enter:進編輯。方向鍵:placement x / y 差 1、Shift 差 22,500ms 後 history 只多一筆
   - Ctrl+D:新卡 placement = 原卡 +24 / +24、選取換成新卡、Ctrl+Z 一次整批消失;Ctrl+A:selectedIds 數 = 視口內
   - 拖卡中 class 含 is-dragging;新卡 mount 時含 is-new、動畫完消失
   - 進編輯 400ms 後其他卡 computed opacity 0.55;Esc 後 200ms 內回 1
4. 壞的修掉,`npm test`、smoke e2e 跑過
5. 接 SectionContextMenu / summarize 的 flash
6. 寫 DECISIONS / PROGRESS / feel-audit 進度行,commit(格式照 git log,結尾 Co-Authored-By 照既有慣例)
7. 回報多米:聚焦模式的新數字要不要留,第三批要不要開

## 🗑️ 這次會話的雜訊(下次別重新討論)
- Browser pane 在這個 session 幾乎整段都是隱藏狀態(session 沒開在視窗裡):show_pane 會拒絕、rAF 不跑、容器 clientWidth 是 0、
  卡片根本不 mount。改用 Playwright 無頭對 dev server 驗,數字才可信。別再花時間試 pane
- 「新卡建立時高度會從 320 跳到內容高」量過是沒有,auto-fit 在同一個 task 跑完,第一幀就是最終高度
- 第一批的四件事(量化、編輯中滾輪、中景字級、Ctrl+Enter)都驗過了,不用再疑
