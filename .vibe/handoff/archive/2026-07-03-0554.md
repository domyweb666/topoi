# Handoff: 全專案體檢收尾 — 清債(死碼/拆檔)、修 build 假綠、桌面 F5 e2e、e2e 切回 prod build

> 產出時間：2026-07-03 05:54
> 前一會話的最後狀態，給下一個會話接續用

## ✅ 這次完成了什麼

- 刪死碼 Toolbar.tsx / CardLink.tsx（全專案零 import，f70a8e7）
- 拆檔守回 §2.1 400 行上限：AiAssistantPanel 504→381（抽 ChatBubble.tsx、conversationScope.ts，592c908）、cardCanvasRenderer 410→291（抽 cardMarkdownParse.ts，395de46）。純搬移零行為變更
- **修好 build 假綠**（a3e6b8f）：根因不是中文路徑，是 rolldown 1.0.0 對 embedWorker 子建置靜默 crash 且 exit 0。升 vite 8.1.3 解決，刪光繞路 workaround（node -e script、scripts/build.{cjs,mjs}、vite-build.sh、遮蔽 .ts 的 vite.config.js）
- fs scope 文件對齊（f61dad7）：scope 實際早已收窄（**/cardbox 四條 + Rust 逃生門），DECISIONS 2026-06-24 補推翻紀錄
- 桌面版 F5 持久化 e2e（47e5992）：e2e/desktop-f5.spec.ts + scripts/desktop-e2e.mjs，`npm run test:e2e:desktop` 一鍵對真 topoi.exe 跑，實測 44.4s 過。smoke 的佔位 skip 拿掉
- 另一個平行會話完成：e2e webServer 切回 prod build + preview（c93672a），並修掉「Node 24 遞迴 rm 中文路徑必炸」的坑（scripts/clean-dist.mjs，記憶檔 project_node_rm_zh_path 已記）

## 🚧 還沒做完 / 待決定

- 備份 zip 匯出/匯入的 native dialog 仍未在 running app 親手點過（記憶檔 project_tauri_win_fsscope 尾註）— native 對話框 CDP 驅動不了，要多米手測一次
- eslint 有 28 個存量 error（react-hooks 新規則：set-state-in-effect、purity），lint 不是閘門所以沒擋事 — 要不要清、要不要進 CI 閘門，待多米決定
- 350 行警戒線內的檔案：AskAiModal 392、CardEditor 388、MultiSelectToolbar 385 — 下次動到時順手拆

## 📌 關鍵決策（這次定下來的，下次別再爭論）

- build 壞掉的鍋不是中文路徑（舊 PROGRESS 記錄是誤判），是 rolldown worker 子建置 — 若再出現「exit 0 但 dist 沒東西」，先查 worker，見 DECISIONS 2026-07-03
- fs scope 問題已終結（**/cardbox 四條 pattern + read/write_external_file 小門），別再回頭動 scope 或 $APPDATA 變數
- e2e 基準：瀏覽器全套 39 過 / 1 skip（desktop spec 設計性跳過）+ 桌面 F5 一條（獨立跑法）

## 📂 下個會話最重要的檔案

- DECISIONS.md ← 新增 2026-07-03 build 根因條目 + 2026-06-24 scope 推翻補記
- PROGRESS.md ← 新增「體檢收尾 2026-07-03」節
- e2e/desktop-f5.spec.ts、scripts/desktop-e2e.mjs ← 桌面 e2e 新基建
- scripts/clean-dist.mjs ← Node 中文路徑 rm 坑的解法（平行會話產物）
- playwright.config.ts ← webServer 已是 prod build + preview

## ⏭️ 下一步從哪繼續

1. 先讀 .vibe/HANDOFF.md（就是這份）
2. 沒有進行中的工作 — 體檢六項全收工、全部已 commit + push
3. 可選起點（依多米指示擇一）：(a) 請多米親手點一次備份 zip 匯出/匯入 dialog 補上最後的手測；(b) 清 eslint 28 個存量 error；(c) 回 PROGRESS「下一步(可選)」清單挑 Heptabase 對齊項目

## 🗑️ 這次會話的雜訊（下次別重新討論）

- 中文路徑 junction / 最小重現的排查過程 — 結論已寫進 DECISIONS 2026-07-03，別重跑
- 「fs scope 還是 ** 要收窄」的擔憂 — 早就收窄了，只是文件沒跟上（已補）
- linkStore 索引增量化、per-card 雲端 merge — 都量過/評過先不做（§5.5）
