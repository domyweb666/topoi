# 桌面 App 雙平台簽章手冊(沒有 Mac 也能做)

> 2026-07-18 在 Topoi 上實測跑通的完整流程。其他 Tauri / Electron 專案照著做即可。
> 核心結論:**Mac 簽章全程不需要 Mac**(OpenSSL 生金鑰 + GitHub Actions 簽),
> **Windows 走 Microsoft Store 不需要買憑證**(Store 收件後自己簽)。

前置採買(兩項,一次搞定):

| 平台 | 要買什麼 | 費用 |
|---|---|---|
| Mac | Apple Developer Program(developer.apple.com) | US$99/年 |
| Windows | Microsoft Partner Center 開發者帳號(partner.microsoft.com) | US$19 一次性(個人) |

先分清楚 Apple 的三個網站,都用同一組帳號登入,功能不同:

- **developer.apple.com** — 憑證在這裡辦
- **appstoreconnect.apple.com** — 上架與人員管理(這條流程用不到)
- **account.apple.com** — App 專用密碼在這裡生

---

## Part 1:macOS 簽章 + 公證

### 1. 在 Windows 上生私鑰和 CSR

```bash
mkdir -p ~/app-signing && cd ~/app-signing
openssl genrsa -out apple-dev-private.key 2048
MSYS_NO_PATHCONV=1 openssl req -new -key apple-dev-private.key \
  -out apple-dev-request.csr \
  -subj "/emailAddress=你的email/CN=你的名字/C=TW"
```

坑:Git Bash 會把 `-subj` 的斜線當路徑轉換,吃掉第一個欄位。`MSYS_NO_PATHCONV=1` 必加,
生完用 `openssl req -in apple-dev-request.csr -noout -subject` 確認三個欄位都在。

### 2. 到 Apple 換憑證

1. 開 https://developer.apple.com/account/resources/certificates/add
2. 選 **Developer ID Application**(不是 Developer ID Installer,也不是 Apple Development)。
   這選項只有「帳號持有人」看得到
3. Profile Type 問的話選 **G2 Sub-CA**(預設)
4. 上傳 `apple-dev-request.csr` → 下載 `developerID_application.cer`

### 3. 合成 .p12

```bash
cd ~/app-signing
# Apple 中繼憑證(鏈完整才簽得動)
curl -sf -o DeveloperIDG2CA.cer https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer
openssl x509 -in DeveloperIDG2CA.cer -inform DER -out intermediate.pem
openssl x509 -in developerID_application.cer -inform DER -out cert.pem
# 隨機密碼 + 合成。-legacy 必加:OpenSSL 3 預設演算法,macOS 的 security import 讀不了
P12PASS=$(openssl rand -base64 18)
openssl pkcs12 -export -legacy -inkey apple-dev-private.key -in cert.pem \
  -certfile intermediate.pem -out apple-cert.p12 -passout pass:"$P12PASS"
echo "$P12PASS" > p12-password.txt
base64 -w0 apple-cert.p12 > apple-cert-base64.txt
```

順手驗證憑證跟私鑰是同一對:

```bash
[ "$(openssl x509 -in developerID_application.cer -inform DER -noout -modulus | openssl md5)" = \
  "$(openssl rsa -in apple-dev-private.key -noout -modulus | openssl md5)" ] && echo OK
```

### 4. 生 App 專用密碼(公證用)

account.apple.com → 登入與安全性 → App 專用密碼 → 產生一組(`xxxx-xxxx-xxxx-xxxx` 格式)。

### 5. 設 GitHub secrets(共 6 個)

Team ID 和簽章身分直接從憑證裡讀,不用去網站查:

```bash
openssl x509 -in developerID_application.cer -inform DER -noout -subject
# CN=Developer ID Application: 名字 (TEAMID) ← 整段 CN 是 SIGNING_IDENTITY,括號內是 TEAM_ID
```

```bash
REPO=帳號/專案名
gh secret set APPLE_CERTIFICATE          -R $REPO < apple-cert-base64.txt
gh secret set APPLE_CERTIFICATE_PASSWORD -R $REPO < p12-password.txt
echo "Developer ID Application: 名字 (TEAMID)" | gh secret set APPLE_SIGNING_IDENTITY -R $REPO
echo "TEAMID"              | gh secret set APPLE_TEAM_ID  -R $REPO
echo "你的AppleID email"   | gh secret set APPLE_ID       -R $REPO
echo "xxxx-xxxx-xxxx-xxxx" | gh secret set APPLE_PASSWORD -R $REPO
```

### 6. workflow 接線(Tauri 用 tauri-action 的話就這幾行)

```yaml
env:
  APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
  APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
  APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
  APPLE_ID: ${{ secrets.APPLE_ID }}
  APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
  APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
```

secrets 沒填時是空字串,tauri-action 會跳過簽章,所以可以先接線再補值。

### 7. 驗證

手動觸發一次 build,在 macOS job 的 log 搜 `Notarizing`,要看到:

```
Notarizing Finished with status Accepted
```

看到 Accepted 就是全通:使用者下載 dmg 直接開,不會出現「無法驗證開發者」。

### 收尾與保命

- `~/app-signing/` 整包(私鑰、.p12、密碼)備份到安全的地方。**私鑰弄丟 = 憑證整組重辦**
- 這個資料夾不進 git、不進雲端同步
- 憑證效期 5 年,到期前用**同一顆私鑰**重生 CSR 換發即可
- 同一顆 Developer ID 憑證可以簽你所有的 app,一個 Apple 帳號辦一次就好

---

## Part 2:Windows(Microsoft Store,免憑證)

### 1. Partner Center 保留名稱

partner.microsoft.com/dashboard → 應用程式與遊戲 → 新產品 → 選 **「MSIX 或 PWA 應用程式」**
(「EXE 或 MSI」那條路才需要自己買憑證,不要選)。

保留名稱後 → 產品管理 → 產品識別頁,抄三個值:

- `Package/Identity/Name`
- `Package/Identity/Publisher`(`CN=一串GUID`)
- `Package/Identity/PublisherDisplayName`

### 2. 打包 MSIX

Tauri 不直接出 MSIX,自己組:AppxManifest + makeappx(Windows SDK 內建,GitHub windows runner 也有)。
現成模板抄 Topoi 專案的三個檔:

- `src-tauri/msix/AppxManifest.template.xml` — manifest 模板
- `src-tauri/msix/identity.json` — 上面抄來的三值填這裡
- `scripts/build-msix.ps1` — 組 layout、代入佔位、makeappx pack

實測踩過的坑,新專案照抄模板就不會再踩:

| 坑 | 解法 |
|---|---|
| manifest 的 `DisplayName` 跟 Store 保留名稱差一個字就退件 | 一字不差照抄(含空格) |
| 版號必須四段數字 | 三段版號補 `.0` |
| DefaultTile 給了 310x310 就強制要 Wide310x150 | 沒有寬版 logo 就只給 Square71x71 |
| .ps1 有中文時 powershell 5.1 用 ANSI 讀,直接 parse error | 檔案存 UTF-8 **含 BOM**,`Get-Content` 全部加 `-Encoding UTF8` |
| 打好的 MSIX 本機雙擊裝不起來 | 正常。Store 收件後才簽,不用理 |
| Store 版不會跑安裝程式(WebView2 bootstrapper 無效) | Win11 內建 WebView2、Win10 隨 Edge 佈署,缺的機器 app 啟動時會提示下載 |

### 3. 上傳

Partner Center → 開始提交 → 套件區丟 `.msix` → 填商店列表(描述、截圖、年齡分級)→ 送出。
審核 1-3 個工作天。之後每次更新版號 +1 再交一顆新的 MSIX。

---

## 之後每次發版

1. 推 `v*` tag → CI 出簽好+公證的 dmg(GitHub Release 草稿)+ MSIX artifact
2. Release 草稿確認後發佈(Mac 使用者從這裡拿)
3. MSIX 上傳 Partner Center 交審(Windows 使用者從 Store 拿)
