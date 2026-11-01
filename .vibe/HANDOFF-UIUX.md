# Handoff(UIUX 這條線):外觀統一、深色模式、對比主題、三格高度分開都做完,剩版本紀錄、強調色與幾件小事

> 產出時間:2026-11-01 10:57
> 這份是「Windows UIUX 審查與修正」這條線的交接。`.vibe/HANDOFF.md` 與根目錄 `HANDOFF.md` 是另一條線(LOD 找路層、效能)在用的,不要覆寫它們。
> 兩條線同時在同一個資料夾工作:commit 前先看 `git status`,只 add 自己改的檔。`src-tauri/Cargo.toml` 那筆未 commit 的改動是另一條線的,別動也別帶進 commit。

## ✅ 這次完成了什麼

全部在本機 master,沒 push(master 領先 origin 33 個 commit,含另一條線的)。

- 清掉舊品牌綠、舊紫,改藕荷代號(`9291874`)
- 設定頁統一一套樣子,新增 `src/app/theme-apple-settings.css`(`1051dd2`)
- 字級收成五階 11/12/13/15/20(`--fs-*`)、顏色變數併成 `--ap-*` 中性與 `--cb-*` 品牌兩組、`--hb-*` 刪掉;新增 `npm run lint:tokens`(`scripts/check-tokens.mjs`)擋寫死色碼與 px 字級(`8ac324a`)
- 問題集未答號碼色加深到 #6e5a63(`607098c`)
- 對話框遮罩拿掉模糊,修打開設定卡頓(`75c7953`)
- 問 AI 輸入框的焦點框改圍整個框、放大編輯筆記格吃滿剩餘空間(`d327634`)
- 拉遠後每張卡只畫單一底色,不疊色帶與原文格(`29146a5`、`883fb88`,動了 src/canvas,多米核准)
- 原文收合時貼卡底、第三區塊加深(`febc5ab`)
- 深色模式:跟隨系統,設定 → 外觀可手動選;`src/app/themeStore.ts`、`src/canvas/canvasPalette.ts`(canvas 色票淺 / 深兩組),Tauri 新增 `core:window:allow-set-theme` 權限換標題列(`6ce952b`)
- 修「點了卡片一直抖」:Windows 傳統捲軸出現 / 消失讓卡高來回跳,筆記格加 `scrollbar-gutter: stable`(`308f402`)
- 筆記格(區塊二)與原文格(區塊三)各自有高度:拉中間那條改筆記格(`metadata.notesPaneH`)、拉卡片下緣改原文格(`sourcePaneH`),卡高 = 標題 + 兩格;拿掉 55% 上限與整張 720 封頂(`f556202`)
- Windows 對比主題:選中狀態改 Highlight、浮層與徽章補邊框、canvas 對比主題色票,新增 `src/app/theme-forced-colors.css`(`5b93c1b`)

## 🚧 還沒做完 / 待決定

多米 11-01 說「照順序做完」,剩下這些,依序:

1. ~~**版本紀錄**~~:2026-11-01 做完(見 DECISIONS.md 同日「卡片版本紀錄」);桌面版實機還沒看(改一張卡 → 隔 10 分鐘再改 → 卡片資訊看版本 → 還原 → 再還原回來)
2. ~~**強調色**~~:2026-11-01 做完(見 DECISIONS.md 同日「互動色跟 Windows 強調色」;桌面版實機待看)。原計畫:多米選「互動狀態跟 Windows 系統強調色」(勾選、選取框、焦點框、主要按鈕);藕荷留給 logo、插畫、卡片色票、標題帶。還沒開始。難處:WebView2 沒穩定的 CSS `AccentColor`,大概要 Rust 端用 windows crate 的 `UISettings` 讀色、開一個 command 給前端;Cargo.toml 另一條線也在改,先協調。CSS 要先把「互動用」與「品牌用」的 `--cb-accent*` 分開(目前混用約 90 處)
3. ~~**小項**~~(2026-11-01 做完,見審查紀錄;卡片庫開著時窄視窗頂列重疊是第 5 條,還沒做)(第三次審查第 1、3、4 條):`tauri.conf.json` 視窗加 minWidth;時光機加「回到原位」;錯誤訊息改三段式、拿掉 console / Toggle / index.json 這類內部名詞
4. ~~**canvas 方向鍵**~~(2026-11-01 做完:Ctrl + 方向鍵跳到隔壁卡;Tab 順序與一卡一停點的 roving 沒做):白板上用方向鍵在卡片之間移動(多米已核准動 src/canvas);目前卡片 Tab 順序是 rbush 查詢順序,不是版面順序
5. ~~**文件**~~(2026-11-01 寫完:快捷鍵表、詞彙表、app圖示規格、主題檢查表補深色與對比主題;圖示三張待多米畫,詞彙表末尾列了畫面上還沒改過來的字):`.uiux-win/05-設計代號/` 補快捷鍵表、詞彙表、app 圖示規格(16 / 32 / 256 要多米親手畫);`主題檢查表.md` 補深色與對比主題兩欄
6. ~~**lint:tokens 掛進 commit 前檢查**~~(2026-11-01 做完:`.githooks/pre-commit` 只查暫存的檔;另一條線第一次 commit 若被擋,照訊息改或 `--no-verify`)
7. **紀錄**:`DECISIONS.md` 還沒寫這次的決定(下面「關鍵決策」那幾條);`.uiux-win/審查紀錄.md` 只記到第 1 件卡片排版,深色、對比主題、三格高度、抖動還沒補

已知限制(做了但不完美):
- 深色模式下插畫(webp)還是淺色底
- 筆記格預留捲軸位置後,DOM 筆記的文字寬比 canvas 算的少一個細捲軸寬,拉遠拉近交界處可能差一個斷行;另一條線在顧交界對齊,要跟它講
- 對比主題下切換另一組對比主題(水色 → 夜空),canvas 色票要重開視窗才換

## 📌 關鍵決策(這次定下來的,下次別再爭論)

- 介面字級五階 11 / 12 / 13 / 15 / 20;卡片裡使用者寫的字不走這套,那一行標「例外:卡片內容」
- 淡灰 `--ap-text-3` 只給不用讀的(箭頭、停用、提示字),要讀的字用 `--ap-text-2`
- Windows 中文固定微軟正黑體(CSS 與 canvas 的字型清單都拿掉了 Noto Sans TC)
- 對話框背景只暗不模糊
- 拉遠後每張卡只有一個底色
- 深色模式:預設跟隨系統,設定可手動選;藕荷在深色下拆三個代號(底 `--cb-accent`、滑過 `--cb-accent-hover`、字 `--cb-accent-text`),紅色拆出 `--ap-danger-fill`
- 三格卡:卡高 = 標題 + 筆記格 + 原文格,兩格各有自己的高;筆記格沒拖過照內容高、最多 480 再自己捲;放大編輯的中間拖桿維持「移動分界」
- `notesPaneH` 放在 CardMetadata 的 index signature 擴充欄,沒改 cardStore 的型別(那個檔要先問)
- 強調色:互動跟 Windows;版本紀錄:每張卡保留舊版(兩個都還沒做)

## 📂 下個會話最重要的檔案

- `.uiux-win/審查紀錄.md`:四次審查與每次修正紀錄,待辦的出處
- `.uiux-win/05-設計代號/代號表.md`、`使用規則.md`、`主題檢查表.md`
- `src/app/theme-apple.css`:代號正本(淺色 `:root` 與深色 `:root[data-theme='dark']`)
- `src/canvas/canvasPalette.ts`:canvas 色票,改代號要同步改這裡
- `src/app/themeStore.ts`、`src/app/theme-forced-colors.css`
- `src/card/editor/useEditorAutoFit.ts`、`usePaneDrag.ts`、`sourceToggleHeight.ts`:三格高度的規則
- `scripts/check-tokens.mjs`

## ⏭️ 下一步從哪繼續

2026-11-01 下午更新:上面「還沒做完」1–7 全部做完(劃掉的那幾條),紀錄在 `DECISIONS.md` 同日各條與 `.uiux-win/審查紀錄.md` 末尾。接下來可以做的:

1. **多米桌面版驗收**(這輪全部只在瀏覽器版 / Playwright 驗過):版本紀錄存檔與還原、換三種 Windows 輔色、第三區塊拉下緣、時光機回到原位、最小視窗、紀錄檔損毀的「打開資料夾」按鈕
2. ~~第三次審查第 5 條:窄視窗頂列重疊~~(2026-11-01 做完:搜尋收放大鏡、聚焦才展開;360 以下收進「更多」)
3. 鍵盤 B 方案(白板一個 Tab 停點 + 純方向鍵走卡);會推翻微移與「→ 進工具列」,要先問
4. app 圖示 16 / 32 / 256 三張等多米畫,規格在 `.uiux-win/05-設計代號/app圖示規格.md`
5. 另一條線(找路層)回來時要知道:2026-11-02 改了 `cardCanvasStyles.ts` 的字級與段距、`cardCanvasWayfinding.ts` 的卡片標題改成跟著 zoom 縮放(`titleMetricsAt`),見 DECISIONS.md 同日「卡片整張白、小地圖灰塊、卡片字級」
6. `e2e/block-dnd.spec.ts` 兩條(連續兩次拖曳、各型別混排)在 11-02 前就失敗:標題那塊找不到拖曳把手,待查
7. `fsAdapter.ts` 392 行,下次動它先拆(候選:loadIndex / 升級檢查拆成 indexFile.ts)

## 🗑️ 這次會話的雜訊(下次別重新討論)

- `npx tsc --noEmit -p .` 什麼都不檢查(根 tsconfig 只是 references);要用 `npx tsc --noEmit -p tsconfig.app.json`。這次前段幾輪回報的「tsc 通過」是空的,後來補跑過全部乾淨
- Playwright 預設藏捲軸,量捲軸相關的 bug 要 `chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })`
- 對比主題用 `page.emulateMedia({ forcedColors: 'active' })` 模擬,但 Windows 實機的四組對比主題還沒人看過
- 這個會話不在任何視窗裡顯示,內建瀏覽器面板是隱藏的(rAF 不跑),量效能要用 Playwright
