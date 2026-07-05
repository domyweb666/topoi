@echo off
chcp 65001 >nul
title Cardbox 啟動器

REM 切換到這個 bat 檔所在的資料夾(就是專案根目錄),
REM 用 %~dp0 而不是寫死中文路徑,避開 cmd 讀中文路徑的編碼雷
cd /d "%~dp0"

echo ============================================================
echo    Cardbox 啟動中...
echo.
echo    - 前端 (Vite) + 後端 (Rust/Tauri) 會一起啟動
echo    - 第一次啟動要編譯 Rust,約 30-60 秒,請耐心等
echo    - App 視窗跳出後即可使用
echo    - !! 請勿關閉這個黑色視窗,關掉 App 也會一起關 !!
echo ============================================================
echo.

REM 確保 Rust 的 cargo 在 PATH(預設安裝在使用者資料夾的 .cargo\bin)
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

REM 確認 npm 存在,找不到就提示
where npm >nul 2>nul
if errorlevel 1 (
  echo [錯誤] 找不到 npm,請確認已安裝 Node.js 並重開機。
  echo.
  pause
  exit /b 1
)

npm run tauri:dev

echo.
echo ------------------------------------------------------------
echo    Cardbox 已關閉。按任意鍵結束視窗。
echo ------------------------------------------------------------
pause >nul
