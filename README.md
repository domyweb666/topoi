<p align="center">
  <img src="docs/brand/marketing/hero-16x9-1536x864.jpg" alt="藕記" width="100%">
</p>

<h1 align="center">藕記</h1>

<p align="center">
  藕斷絲連:卡片拆開寫,想法連起來。<br>
  一張無限大的白板,你所有的卡片筆記都攤在同一面上。
</p>

<p align="center">
  <a href="https://github.com/domyweb666/topoi/releases/latest">下載</a> ·
  <a href="#畫面">畫面</a> ·
  <a href="#功能">功能</a> ·
  <a href="#常用操作">常用操作</a> ·
  <a href="#資料存在哪">資料存在哪</a> ·
  <a href="#開發">開發</a>
</p>

---

## 下載

到 [Releases](https://github.com/domyweb666/topoi/releases/latest) 下載最新版。

| 系統 | 檔案 | 說明 |
|---|---|---|
| Windows 10 / 11 | `Ouji_x.y.z_x64-setup.exe` 或 `Ouji_x.y.z_x64.msi` | 兩個擇一裝就好,一般用 exe |
| macOS(Intel 與 Apple 晶片) | `Ouji_x.y.z_universal.dmg` | 已簽章並通過 Apple 公證,打開 dmg 拖進「應用程式」就能用 |

Windows 安裝檔沒有買程式碼簽章憑證,第一次執行時 SmartScreen 會跳「Windows 已保護您的電腦」。按「其他資訊」→「仍要執行」就能裝。Microsoft Store 版(商店名稱「Topoi 卡片盒」)由微軟簽章,不會有這個提示。

從 0.2.0 和更早的版本升上來:那些版本的程式名稱是舊代號 Topoi,裝了 0.2.1 之後電腦裡會同時有「Topoi」和「藕記」,用藕記就好,舊的 Topoi 從「設定 → 應用程式」移除(Mac 把 Topoi.app 丟進垃圾桶)。Windows 移除時不要勾「Delete the application data」,勾了會清掉藕記的設定;卡片放在家目錄的資料夾,兩種情況都不受影響。

升級直接裝新版蓋過去,卡片放在家目錄的資料夾裡,安裝、解除安裝、覆蓋升級都碰不到(見[資料存在哪](#資料存在哪))。

## 為什麼做這個

盧曼用一櫃紙卡寫出 70 本書。紙卡做得到、數位筆記反而弄丟的三件事,藕記想把它們做回來。

<table>
  <tr>
    <td width="33%"><img src="src/assets/illustrations/sin-space.webp" alt="記得它在哪"></td>
    <td width="33%"><img src="src/assets/illustrations/sin-serendipity.webp" alt="順手翻到舊卡"></td>
    <td width="33%"><img src="src/assets/illustrations/sin-links.webp" alt="連起意思相近的卡"></td>
  </tr>
  <tr>
    <td valign="top"><b>記得它在哪</b><br>每張卡片在同一張白板上有固定位置,像實體桌面,你的手記得「那張在右下角第三排」。</td>
    <td valign="top"><b>順手翻到舊卡</b><br>翻找的路上會撞見忘記的舊卡。時光機和附近的卡,讓早就忘了的想法有機會回來。</td>
    <td valign="top"><b>連起意思相近的卡</b><br>概念相近但用詞不同的想法,搜「第一性原理」,找得到那張寫「成本最底層是什麼」的卡。</td>
  </tr>
</table>

## 畫面

### 白板

所有卡片在同一張白板上,沒有「換白板」這回事。卡片之間拉線就是連結,幾張相關的卡可以框成一個群組。

![白板](docs/readme/board-light.webp)

深色模式跟著系統切換,也可以在設定裡手動選。

![白板(深色)](docs/readme/board-dark.webp)

### 拉遠鳥瞰

縮小到 5% 可以看到整張白板。這張圖是 5000 張卡片:拉遠之後卡片換成輕量的樣子畫,只留標題和連線,所以平移縮放一樣順。哪一區寫了什麼、哪幾群之間有線連著,一眼就看得到。

![5000 張卡片鳥瞰](docs/readme/birdseye.webp)

### 寫卡片

點一下卡片就能寫,游標會落在你點的那個字上。打 `[[` 叫出卡片清單,選一張就連過去;打 `/` 叫出區塊選單(標題、清單、表格、程式碼…);打 `#` 開頭的字會變成標籤。

![打 [[ 引用另一張卡](docs/readme/edit-link.webp)

### 搜尋

`Ctrl+K` 搜尋。全文搜尋找字面,語意搜尋找意思。語意模型在你的電腦上跑,第一次用會下載約 110MB 的模型,之後離線也能搜,筆記內容不會上傳到任何地方。

![全文搜尋](docs/readme/search.webp)

## 功能

#### 白板與卡片

- 單一無限白板,縮小到底可以鳥瞰全部卡片,5000 張卡片照樣順
- 卡片之間拉線建立連結,可加盧曼編號(例如 `21/3d1`)
- 群組框:框選幾張卡按 `Ctrl+G`,框起來取個名字、換個顏色
- 選一段文字拖到卡外,那段會剪成一張新卡,並自動連回原本那張
- 對齊參考線、方向鍵微移、`Ctrl + 方向鍵` 跳到那個方向最近的卡

#### 編輯

- markdown 編輯:標題、清單、待辦、引用、表格、程式碼、粗體斜體
- `[[` 引用卡片、`#` 標籤、`/` 區塊選單
- 中日韓輸入法組字時不會被打斷、不會存到一半的字
- 卡片可以放大成整頁來寫
- 每張卡有版本紀錄,改壞了可以挑一個舊版還原

#### 找卡片

- 全文搜尋 + 本機語意搜尋
- 時光機:隨機翻出 30 天沒看過的舊卡
- 卡片庫:所有卡片排成格子,還沒放上白板的卡可以拖上去
- 標籤庫:列出所有標籤,看每個標籤底下有哪些卡
- 卡片資訊:看反向連結、連出去的卡、標籤

#### 問 AI(選用)

- 對選中的卡片提問、整理摘要、找可能相關的卡
- 只有你按下去才會送出。可以接本機的 Claude Code 或 Codex(用你自己的訂閱額度),或在設定頁填自己的 API key,接任何 OpenAI 相容的服務
- 沒設定的話,問 AI 不會送出任何東西

#### 外觀

- 淺色、深色、跟隨系統;Windows 對比主題也看得清楚
- 可以調「拉遠到多少就換成輕量卡片」(設定 → 外觀 → 完整卡片)

## 常用操作

完整清單在 app 的「設定 → 快捷鍵」。

| 操作 | 結果 |
|---|---|
| 工具列「新卡片」 | 在畫面中央建一張卡 |
| 白板空白處按右鍵 | 在你點的位置建卡 |
| 點一下卡片 | 進入編輯 |
| `Esc` 或點空白 | 退出編輯 |
| 滾輪 | 縮放,以游標位置為中心 |
| 中鍵拖曳,或按住空白鍵拖曳 | 平移整張白板 |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 放大、縮小、回到 100% |
| 左鍵拖白板空白處 | 框選多張卡 |
| 拖卡片工具列的連線鈕到另一張卡 | 建立連線 |
| `Ctrl+G` | 把選中的卡框成群組 |
| `Ctrl+K` | 搜尋 |
| `Ctrl+Z` | 復原上一步白板操作 |

macOS 上 `Ctrl` 換成 `⌘`;觸控板雙指滑動是平移,捏合是縮放。

## 資料存在哪

你的卡片就是 markdown 純文字檔,存在你自己的電腦裡。哪天不用藕記了,筆記照樣打得開。

預設資料夾在家目錄的 `Topoi`(Windows 是 `C:\Users\你的名字\Topoi`,macOS 是 `~/Topoi`):

```
Topoi/
  cardbox/
    cards/<卡片 id>.md    每張卡一個檔,開頭是 YAML frontmatter,下面是正文
    index.json            卡片在白板上的位置、連線、群組框
    embeddings.json       語意搜尋用的向量(刪掉會自動重算)
    .versions/            每張卡的舊版
    backups/              升級前、載入另一台的版本前的自動備份
```

「設定 → 資料與備份」可以匯出整包備份,也可以把卡片匯出成一張張 `.md` 檔。

### 幾台電腦輪流用

在「設定 → 資料與備份 → 同步資料夾」選一個雲端資料夾,每台電腦都選同一個。Dropbox、Google 雲端硬碟、OneDrive、iCloud 等常見的會自動列出來,其他的自己選資料夾就好。藕記不會登入你的雲端帳號,檔案由雲端廠商的桌面程式負責上傳。

- 正在用的卡片留在本機。同步資料夾裡是 `藕記同步/cardbox/` 底下的 zip,跟「匯出備份」同一種格式。
- 關閉藕記時會寫一份,開著的時候有修改大約每 5 分鐘寫一份。換另一台之前,先等雲端程式傳完。
- 另一台有新的,打開藕記時會問你要不要載入。兩台都改過的話要選一份,沒選的那份會留著,用「匯入備份」就能拿回來:選了另一台的,這台原本那份在 `backups/sync-conflict-日期.zip`;選了這台的,另一台那份留在同步資料夾裡。
- 語意搜尋的向量不會同步,第一次載入後會在背景重算。
- 以前把資料夾直接指到雲端的人,打開同步時藕記會先複製一份回本機,雲端裡原本那份不會刪。每台電腦都要更新並打開同步。

### 支援對話會送出什麼

「設定 → 支援對話」可以直接寫訊息給多米,回覆會出現在同一頁。你按下傳送,藕記才會把訊息送到 domyweb.org,沒傳過訊息的話這個功能不會連網。

- 會送出:你寫的字、你附的圖、藕記版本、Windows 或 macOS 版本、處理器類型、語言。圖會先在你的電腦上重存成一份 JPG,照片裡的拍攝地點不會跟著送出。
- 不會送出:你的卡片。
- 送到之後:文字會交給 Anthropic 的 Claude 自動分類,圖不會拿去分類。多米找問題時,可能把對話和圖交給寫程式用的 AI 工具。第一次傳送前,藕記會先問你同不同意。
- 傳過訊息之後,打開藕記或切回藕記視窗時,會連到 domyweb.org 看有沒有新回覆。

藕記用一串隨機代碼認出這是你的對話,不用留名字或信箱。代碼不放在上面的 `cardbox` 資料夾裡,雲端同步和匯出備份都帶不走它,所以換一台電腦看不到舊的對話。位置在:

- Windows(從官網下載安裝的):`%LOCALAPPDATA%\tw.domi.cardbox.support\identity.txt`
- macOS:`~/Library/Application Support/tw.domi.cardbox.support/identity.txt`

從官網下載的版本和 macOS 版,移除藕記不會刪掉這個檔,要自己刪。刪了之後,以前的對話就找不回來。

Microsoft Store 版不一樣:照[微軟的文件](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes),商店版在 AppData 新建的檔會存到藕記專用的私有位置,移除藕記時一起刪掉,以前的對話也就找不回來。電腦上如果已經有官網版留下的代碼檔,Windows 10 1903 以後的商店版會沿用那個檔,移除商店版不會刪到它。這一段是照文件寫的,還沒有實機測過。

## 開發

需要 Node.js 22 和 Rust toolchain。

```bash
npm install
npm run tauri:dev      # 桌面版,讀寫 ~/Topoi
npm run dev            # 純瀏覽器版,資料只在記憶體,重新整理就清空,拿來壓測和快速預覽
```

檢查:

```bash
npx tsc -p tsconfig.app.json --noEmit
npm run lint
npx vitest run         # 單元測試
npx playwright test    # E2E(輸入法、選取、拖曳)
```

技術:React 19 + TypeScript + Vite。無限畫布自己寫,拉遠時卡片改用 Canvas 2D 畫;富文本用 Slate,全白板只有正在編輯的那一張卡掛編輯器,其他卡只畫靜態內容,5000 張卡也不會卡。狀態用 Zustand,視口內的卡片用 rbush 空間索引找;桌面版是 Tauri 2。全文搜尋 MiniSearch,語意搜尋 transformers.js 在本機跑。

支援對話要在本機試,先開假的官網,再讓藕記連過去(正式打包的版本一律連 domyweb.org,不吃這個變數):

```bash
node scripts/support-mock.mjs                                   # http://localhost:4599,用法寫在檔案開頭
VITE_SUPPORT_BASE_URL=http://localhost:4599 npm run dev         # PowerShell 先打 $env:VITE_SUPPORT_BASE_URL='http://localhost:4599'
```

### 發版

1. 版號五處要一致:`package.json`、`package-lock.json`(`npm version <版號> --no-git-tag-version`)、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`(`cargo update -p topoi --offline`)
2. commit 後推 `v<版號>` tag,GitHub Actions 會打出 Windows exe/msi、macOS universal dmg(簽章 + 公證),放進 Release 草稿,另外產一顆給 Microsoft Store 的 MSIX
3. 到 Releases 確認草稿後發布;MSIX 從 Actions 頁面下載,手動上傳 Partner Center

### 文件

- [CLAUDE.md](./CLAUDE.md):專案規範,改程式前先看
- [PROGRESS.md](./PROGRESS.md):開發進度
- [DECISIONS.md](./DECISIONS.md):做過的設計決策和理由
- [docs/縮放層級總表.md](./docs/縮放層級總表.md):拉遠拉近時卡片的四種樣子與所有門檻

## License

(待定)
