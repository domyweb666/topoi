# 把 tauri build 出的 topoi.exe 打成 Microsoft Store 上架用的 MSIX。
# Store 收件後會自己簽章,這裡不簽(所以本機直接雙擊這顆 msix 會裝不起來,是正常的)。
#
# 用法:
#   npm run tauri build                # 先產出 exe
#   pwsh scripts/build-msix.ps1       # 打包,輸出到 src-tauri/target/msix/
#
# -IdentityPath 供測試時指定別的 identity 檔,平常不用帶。
param(
  [string]$IdentityPath = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $IdentityPath) { $IdentityPath = Join-Path $root 'src-tauri/msix/identity.json' }

$identity = Get-Content $IdentityPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($identity.identityName -like 'FILL_*') {
  Write-Host 'identity.json 還是佔位值 — 先從 Partner Center 的 Product Identity 頁抄三個值進來。本次略過 MSIX。'
  exit 0
}

$conf = Get-Content (Join-Path $root 'src-tauri/tauri.conf.json') -Raw -Encoding UTF8 | ConvertFrom-Json
# Store 要求四段數字版號,tauri 是三段,補 .0
$version = "$($conf.version).0"

$exe = @(
  (Join-Path $root 'src-tauri/target/release/topoi.exe'),
  (Join-Path $root 'src-tauri/target/x86_64-pc-windows-msvc/release/topoi.exe')
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exe) { throw '找不到 topoi.exe,先跑 npm run tauri build' }

$makeappx = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\makeappx.exe' -ErrorAction SilentlyContinue |
  Sort-Object FullName | Select-Object -Last 1
if (-not $makeappx) { throw '找不到 makeappx.exe — 需要 Windows 10/11 SDK(GitHub windows runner 內建)' }

# 組 layout:exe + Assets + 代入佔位後的 manifest
$layout = Join-Path $root 'src-tauri/target/msix-layout'
if (Test-Path $layout) { Remove-Item $layout -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $layout 'Assets') | Out-Null
Copy-Item $exe $layout
foreach ($asset in 'StoreLogo.png', 'Square150x150Logo.png', 'Square44x44Logo.png', 'Square71x71Logo.png') {
  Copy-Item (Join-Path $root "src-tauri/icons/$asset") (Join-Path $layout 'Assets')
}

$manifest = Get-Content (Join-Path $root 'src-tauri/msix/AppxManifest.template.xml') -Raw -Encoding UTF8
$manifest = $manifest.
  Replace('{{IDENTITY_NAME}}', $identity.identityName).
  Replace('{{PUBLISHER}}', $identity.publisher).
  Replace('{{PUBLISHER_DISPLAY_NAME}}', $identity.publisherDisplayName).
  Replace('{{DISPLAY_NAME}}', $identity.displayName).
  Replace('{{VERSION}}', $version)
Set-Content -Path (Join-Path $layout 'AppxManifest.xml') -Value $manifest -Encoding utf8

$outDir = Join-Path $root 'src-tauri/target/msix'
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
$out = Join-Path $outDir "Topoi_${version}_x64.msix"
if (Test-Path $out) { Remove-Item $out -Force }

& $makeappx.FullName pack /d $layout /p $out /o
if ($LASTEXITCODE -ne 0) { throw "makeappx 失敗 (exit $LASTEXITCODE)" }
Write-Host "完成:$out — 拿去 Partner Center 上傳(不用簽章)"
