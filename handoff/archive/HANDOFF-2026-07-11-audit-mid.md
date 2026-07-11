# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-07-11)

正在執行 **docs/audit-2026-07-11.md 全面審查報告的修復**(多米指示「全執行」,63 條確認發現)。12 個批次任務,前 7 個已落地並 commit,第 7 個(Canvas 效能)實作完成但**驗證被 session 限額切斷**,要先回頭驗。

限額 15:20(Asia/Taipei)重置。接續前先丟一個「回覆 OK」的探針 subagent 確認跑得動。

## 已完成並 commit(對照報告的發現 ID)

| commit | 內容 |
|---|---|
| ab56ac1 | 未提交批次收尾 + M17 匯出錯誤下沉 saveFile.ts |
| 1c3c9bb | M27 vitest 裝回 + npm test script(9 檔 52 測) |
| c290bda | 持久化五連補 H6/M7/M8/M9/M11/L5(原子寫入、lost-update、autosave toast、交易式還原、備份前 flush、殭屍卡) |
| 142c4d2 | H5/H7 關窗可靠 flush(closeGuard)+ 啟動失敗出口(InitErrorScreen);App.tsx 快捷鍵搬到 appHotkeys.ts |
| a33890a | H2/H4/M3/M5/M6/M18/M26/L2/L3 鍵盤防護、removeCards 複合 undo(deleteCards.ts)、批次 mutation、metadata 型別收口 |
| e7b864b | H8/H9/M14/M15/M16/M24/L6/L7/L9 單編輯器不變量、```lang code fence、IME 退出不丟字、tag 剝除保護區、scheme allowlist;CardEditor 抽 useEditorCheckpoint |
| 2c504cc | **(WIP)**Canvas 效能 H1/H3/M1/M2/L1/L10 — 見下 |

驗證基準線:`npx tsc -b` 0 錯、`npm test` **69 測全綠**、`npm run build` 過。既有(非本輪造成)eslint 錯誤:App.tsx×3、CardEditor×2、SectionEditor×1、CanvasLayer×1、SnapshotPreloader×2、DraggableBlock×14、CardRefChip×1,改檔時別新增就好。

## 第一件事:驗 2c504cc(Canvas WIP)

實作代理改完 6 個檔後在驗證階段被切斷。tsc/vitest/build 都綠,但:

1. 沒逐條對照 docs/audit-2026-07-11.md 的 H1/H3/M1/M2/L1/L10 節(含「驗證員修正建議」)核對實作完整性——尤其 M1 的 wrap 快取要連 width 一起存、fontPx<4 門檻要用螢幕字級判斷這兩個細節
2. perf e2e 沒跑:`npx playwright test e2e/perf-links.spec.ts`(還有 e2e/perf-10000.spec.ts)
3. 驗完沒問題就繼續往下(commit 歷史不改);有問題修在新 commit

## 剩下的批次(任務 8-12,對照報告 ID)

- **任務 8 Tauri/安全**:H11(lib.rs read/write_external_file 收權限)、M10(single-instance)、M13(base64 IPC)、M23(CSP)、L13(http scope)、L14(shell allowlist 死設定)。動 src-tauri 後至少 `cargo check`(此機有 Rust)
- **任務 9 AI/搜尋**:H10(embedding 搬出 index.json,schemaVersion+1 + migration)、M4(spawnAiCard 進 history)、M19(rag 接上或刪)、M20(刪 AskAiModal 死碼)、M21(問 AI 可取消+timeout)、M22(摘要 prompt 上限)、L11、L12
- **任務 10 UI 打磨**:M25(confirm Esc 穿透)、L15(API key 備註)、L16(z-index,修多選工具列蓋 modal 遮罩)、L17(App.css 死選擇器)、L18(側欄拖寬 localStorage 節流)
- **任務 11 測試/CI**:M30(IME 測試)、M31(單編輯器不變量測試)、M32(最小 CI)、L19(e2e retries)
- **任務 12 文件 + 收尾**:M28(AGENTS.md 過期分叉)、M29(README/CLAUDE.md 失真;**CLAUDE.md 變更要列 diff 給多米看**)、L20(storageAdapter 過期註解)、L4(拆檔評估:MultiSelectToolbar 393、CardEditor 359)、PROGRESS/DECISIONS 補記、跑全套 e2e

執行模式(前 7 批的作法,沿用):一批 = 一個 subagent,prompt 給發現 ID + 指去讀報告該節 + 專案規範(禁 any、400 行上限、簡潔>抽象)+ 驗收命令;回報後主會話抽查 diff、自跑 tsc+test,再 commit(格式照 git log 前幾筆)。

## 給多米的累積實測清單(桌面版 tauri:dev)

1. 關窗 flush:卡片打字後 5 秒內按 X → 重開字要在;連按兩次 X 不卡死
2. 備份還原:匯出備份 → 匯入還原;還原前會自動做 pre-restore 備份(cardbox/backups/)
3. 全螢幕編輯點 card-ref chip → 換卡不再雙編輯器
4. 注音組字中點白板退出 → 組字前的字要在
5. 匯出到唯讀資料夾 → 要有失敗 toast 不再沒反應
6. 框選多卡 Delete → 一次 Ctrl+Z 整批回來;搜尋框裡按 Backspace 不再刪卡
7. Canvas 批次驗完後:10k 卡(?seed=10000)pan/zoom 要順、minimap 拖曳要順

## 工作區狀態

乾淨,無 stash、無分支,全部在 master。單元測試 69 綠是基準,掉下去就是新改動弄的。
