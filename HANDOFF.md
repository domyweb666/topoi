# HANDOFF — 給下一個會話

> 每次交接覆寫這份。舊版備份在 handoff/archive/。詳細進度看 PROGRESS.md,設計決策看 DECISIONS.md。

## 現在狀態(2026-07-11,審查修復全部完成)

docs/audit-2026-07-11.md 的 63 條發現已全數處理完:62 條修復落地(13 個 commit,對照表在 PROGRESS.md「2026-07-11 全面審查 + 修復執行」節),最後 1 條(L4 拆檔)是評估性質,三個拆檔提案等多米核准才動手。**未 push**,全部在本機 master。

驗證基準:`npx tsc -b` 0 錯、`npm test` 72 測全綠、`npm run build` 過、web e2e 全套 50 過/1 skip/0 敗(零 retry)、desktop e2e 綠(3.1s)、`cargo check` 過。

## 等多米決定的事

1. **L4 拆檔三案**(詳見審查收尾回報,或問這個會話):AiAssistantPanel 399 行抽 useAiChat hook、MultiSelectToolbar 393 行抽 alignCards 純函式、fsAdapter 393 行可拆但不急。核准哪個做哪個。
2. **lint 債 45 條**:master 既有的 eslint react-hooks v7 新規則告警,CI 的 lint step 暫掛 continue-on-error。有一張背景任務 chip 可以直接開工;清完把 ci.yml 的 continue-on-error 拿掉。
3. **push 到 origin**:13 個 commit 還在本機。
4. **桌面實測清單**:見 PROGRESS.md 對照表下方或問這個會話;最重要的是 CSP(用 tauri:build 正式包開 F12 看有無 Refused)、備份還原、embedding v2 migration(開既有資料應看到自動備份 toast + cardbox/embeddings.json 生成)、關窗 flush、問 AI 停止鈕。
5. `%TEMP%\topoi-e2e-*` 五個 e2e 殘留資料夾可刪(裡面只有 seed 歡迎卡)。

## 這輪的兩個意外收穫(已修,多米應知道)

1. **checkpoint 真 bug**:useEditorCheckpoint 的 deps 寫法讓每個 keystroke 都全量 flush,5 秒 checkpoint 形同虛設、SaveIndicator 從不亮、IME 守衛被繞過。IME e2e 測試寫下去才揪出來的。
2. **桌面 app 的資料指標被 e2e 污染**:desktop-f5 舊版把還原邏輯寫在 test 本體 finally,超時後跑不到,`localStorage.cardbox.dataDir` 從 07-05 起一直指著 %TEMP% 臨時資料夾。已還原回預設位置,真資料(17 張卡)無損。

## 慣例(下個會話沿用)

- 大批修改 = 一批一個 subagent + 主會話抽查後 commit;commit 格式照 git log
- session 限額撞掉 subagent 時:等重置 → 探針(「回覆 OK」)→ 從中斷點續(SendMessage 回原 agent 或重派)
- 既有 eslint 錯誤別新增就好(45 條清單見 CI lint step 輸出)
