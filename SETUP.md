# SETUP.md — Cardbox 專案設置流程

> ⚠ 歷史文件(2026-05 純網頁版時代)。專案後來 Tauri 化,照這份做出來的環境跑不了桌面版;
> 現行環境需求與開發指令見 [README.md](./README.md)(需要 Rust toolchain)。

> 這份文件是「從零到第一次跑起來」的完整步驟。照著做就對了。
> 如果你中間關掉電腦過幾天再回來,從這份文件接著做也不會迷路。

---

## 你需要先準備好

- [ ] **Node.js 20 或更新**(用 `node -v` 檢查,沒有的話去 https://nodejs.org 裝)
- [ ] **Git**(用 `git --version` 檢查)
- [ ] **Claude Code**(已經裝好可以用)
- [ ] **下載好的 5 個檔案**:CLAUDE.md, PROGRESS.md, DECISIONS.md, README.md, .gitignore

---

## 完整流程(預計花 15-30 分鐘)

### Step 1:建立專案資料夾

```bash
# 建立資料夾(路徑可以改成你慣用的)
mkdir -p ~/Projects/cardbox
cd ~/Projects/cardbox

# 確認你在對的位置
pwd
# 應該顯示 /Users/<你的帳號>/Projects/cardbox
```

### Step 2:把下載的 5 個檔案搬進來

把這 5 個檔案放進 `~/Projects/cardbox/`:

- CLAUDE.md
- PROGRESS.md
- DECISIONS.md
- README.md
- .gitignore

確認一下:

```bash
ls -la
# 應該看到上面 5 個檔案
# 注意 .gitignore 是隱藏檔,要 ls -la 才看得到
```

### Step 3:初始化 git

```bash
git init
git add .
git commit -m "init: project skeleton with CLAUDE.md, PROGRESS.md, DECISIONS.md"
```

**為什麼先 commit 一次?** 因為下一步用 Vite 初始化會產生很多檔案,先 commit 一次當基準點,之後出事可以 reset 回來。

### Step 4:用 Vite 初始化 React + TS 專案

```bash
npm create vite@latest . -- --template react-ts
```

**注意這幾個提問**:

- 它會警告 **「Current directory is not empty」**(目錄不是空的) → 選 **「Ignore files and continue」**
- 如果問要不要覆蓋 **README.md** → 選 **No**(保留你下載的版本)
- 如果問要不要覆蓋 **.gitignore** → 選 **No**(保留你下載的版本)

跑完之後你的資料夾會多出 `package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`、`src/`、`public/` 等。

### Step 5:安裝依賴

```bash
# 先裝 Vite 的預設依賴
npm install

# 再裝專案核心依賴
npm install zustand immer rbush slate slate-react slate-history dexie minisearch
npm install -D @types/rbush
```

**這幾個套件分別是幹嘛的**(以後 AI 問你要不要換的時候,你才有底):

| 套件 | 用途 |
|---|---|
| zustand | 狀態管理(取代 Redux) |
| immer | 不可變資料更新(配 zustand 用) |
| rbush | 空間索引,5K+ 卡片找視口內必備 |
| slate / slate-react / slate-history | 富文本編輯器 |
| dexie | IndexedDB 包裝,持久化用 |
| minisearch | 純前端全文搜尋 |
| @types/rbush | rbush 的 TypeScript 型別 |

### Step 6:確認跑得起來

```bash
npm run dev
```

打開瀏覽器到 **http://localhost:5173**,應該看到 Vite + React 的預設歡迎頁(有個轉動的 logo)。

看到了就 ✅ 成功。**Ctrl+C** 關掉 dev server。

### Step 7:第二次 commit

```bash
git add .
git commit -m "init: Vite + React + TS + core dependencies"
```

到這一步,你的「環境基礎」就建好了。

---

## 接下來:第一次用 Claude Code

### Step 8:把專案資料夾打開到 Claude Code

打開 Claude Code,把 `~/Projects/cardbox` 這個資料夾加進去。

### Step 9:第一句話這樣下(直接複製貼上)

```
請先依序讀完以下三個檔案:
1. CLAUDE.md
2. PROGRESS.md
3. DECISIONS.md

讀完之後,跟我確認以下幾件事:
- 這個專案的目標是什麼?
- 為什麼我們不用 tldraw?
- 階段 1 的驗收標準是什麼?
- 你看到 CLAUDE.md 第 5.2 節列出的「動之前要先問」的檔案有哪些?

確認完後,我們開始階段 0 剩下的事:
按 CLAUDE.md 第 2.2 節建立 src/ 完整目錄結構,
並把 Vite 預設的 App.tsx 改造成一個空白畫布(全螢幕灰色背景就好,
不要做任何功能)。

注意:每個檔案先建立一個帶 TODO 註解的空殼即可,不要急著寫實作。
```

**為什麼這樣下指令?**

- **先讀文件再做事** → 避免 AI 用自己想像的方式做
- **要它回答問題** → 確認它真的讀進去了,不是隨便回「好我懂」
- **明確說「先建空殼」** → 避免 AI 一次寫太多東西,後面失控

### Step 10:Code Review 檢查清單

Claude Code 做完後,你要自己檢查:

- [ ] 目錄結構是不是符合 CLAUDE.md 第 2.2 節
- [ ] 有沒有任何檔案超過 400 行(理論上空殼不可能,但確認一下)
- [ ] 跑 `npm run dev` 還跑得起來嗎
- [ ] 看到的是空白灰色畫面(不是 Vite 預設頁)

都通過,commit 一次:

```bash
git add .
git commit -m "feat: scaffold src/ structure per CLAUDE.md §2.2"
```

把 PROGRESS.md 對應的項目打勾(這個你要手動改,或叫 Claude Code 改也行)。

---

## 接下來的工作節奏

### 每次跟 Claude Code 開始新工作時

1. 先說:「讀 PROGRESS.md 看現在進度」
2. 給今天的任務(最好是 PROGRESS.md 上「進行中」的某一項)
3. AI 做完後,你檢查、跑測試、commit
4. 改 PROGRESS.md 標記完成

### 階段切換時(這是關鍵)

**不要讓 AI 自己決定何時進下個階段**。每個階段結束時,你要自己看:

- 階段 1 結束 → 自己用 Chrome DevTools Performance 錄一段,5000 張卡片時 frame time < 16ms,才能進階段 2
- 階段 2 結束 → 自己手動測試新增、編輯、儲存、重開 app 資料還在,才能進階段 3
- 以此類推

驗收通過了,改 PROGRESS.md 的「目前階段」,告訴 Claude Code「進入階段 X」。

### 卡關時

CLAUDE.md 第 5.7 節有寫求助順序:
1. 重讀 CLAUDE.md
2. 看 DECISIONS.md
3. 看 git log
4. 問人類(就是你自己思考,或回來找我)

---

## 常見問題

### Q1:Vite 初始化時不小心覆蓋了我的 README.md / .gitignore 怎麼辦?

```bash
# git 還沒 commit 過 Vite 的版本之前
git checkout README.md .gitignore
# 就會還原成你下載的版本
```

如果已經 commit 過了,從上一個 commit 還原:

```bash
git log  # 找到「init: project skeleton」那次的 hash
git checkout <hash> -- README.md .gitignore
```

### Q2:`npm install` 跑超久或失敗?

- 確認 Node.js 是 20 或更新
- 試試刪掉 `node_modules/` 跟 `package-lock.json` 重來:
  ```bash
  rm -rf node_modules package-lock.json
  npm install
  ```
- 如果在台灣網路慢,可以換 npm registry:
  ```bash
  npm config set registry https://registry.npmjs.org/
  ```

### Q3:Claude Code 沒讀我的 CLAUDE.md 怎麼辦?

明確指令它:「請先用 view 工具讀 CLAUDE.md 整個檔案,讀完跟我複述你看到的第 5.2 節列了哪些檔案」。

如果它還是裝沒看到,**把對話砍掉重開**,有時候 context 太長 AI 會忘記。

### Q4:不小心把 node_modules 加進 git 了?

```bash
git rm -r --cached node_modules
git commit -m "fix: remove node_modules from tracking"
```

確認 `.gitignore` 裡有 `node_modules/`(我給你的版本有)。

### Q5:我想跨裝置開發,程式碼怎麼同步?

照 userMemories 看你最近在研究 Claude Code + GitHub 的跨裝置工作流。建議:

```bash
# 在 GitHub 開個 private repo(不要 public,避免你的卡片想法被偷)
git remote add origin git@github.com:<你的帳號>/cardbox.git
git push -u origin main
```

之後另一台機器:

```bash
git clone git@github.com:<你的帳號>/cardbox.git
cd cardbox
npm install
npm run dev
```

### Q6:我想中途暫停這個專案,以後回來怎麼接?

- 確保 PROGRESS.md 寫清楚「目前在哪、下一步要做什麼」
- 確保最新的 commit 有完整訊息
- 如果有當下沒解決的問題,寫進 PROGRESS.md 的「卡關紀錄」

回來時:讀 PROGRESS.md → 讀最近 5 個 commit → 跑 `npm run dev` 確認能跑 → 接著做。

---

## 一個重要心理建設

這個專案的目標是 **「自用級可運作的卡片盒軟體」**,不是「商業級 SaaS」。

意思是:
- 介面不用美得像 Heptabase
- 不用做雲端同步、跨裝置
- bug 容忍度比商業產品高
- **但編輯流暢度和 5000 張卡片不卡這兩件事不能妥協**

把力氣放在對的地方。階段 1-3 是地基,階段 4 才是靈魂(時光機、附近卡片、語意搜尋),不要在地基上花太久。

---

## 變更紀錄

- 2026-05-08:初版(多米 + Claude)
