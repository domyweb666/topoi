// npm install 時(package.json 的 prepare)把 git hook 指到 .githooks/,不靠 husky 這類套件。
// 不是 git 資料夾(例如從壓縮檔安裝)或沒有 git 時安靜跳過,不能讓安裝失敗
import { execFileSync } from 'node:child_process'

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' })
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' })
  console.log('[install-hooks] commit 前檢查已啟用(.githooks/pre-commit)')
} catch {
  console.log('[install-hooks] 不是 git 資料夾,略過')
}
