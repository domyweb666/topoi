// 桌面版 e2e 編排:啟動 tauri:dev(帶 WebView2 remote debugging)→ 等 CDP 就緒
// → 跑 e2e/desktop-f5.spec.ts → 收掉 app。
// 用法:npm run test:e2e:desktop
import { spawn, spawnSync } from 'node:child_process'

const PORT = 9223

const env = {
  ...process.env,
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: [
    process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS ?? '',
    `--remote-debugging-port=${PORT}`,
  ]
    .join(' ')
    .trim(),
}

console.log(`[desktop-e2e] 啟動 tauri:dev(CDP port ${PORT})…`)
const app = spawn('npm', ['run', 'tauri:dev'], {
  env,
  shell: true,
  stdio: ['ignore', 'pipe', 'pipe'],
})
app.stdout.on('data', (d) => process.stdout.write(`[tauri] ${d}`))
app.stderr.on('data', (d) => process.stderr.write(`[tauri] ${d}`))

function killApp() {
  if (process.platform === 'win32') {
    // taskkill /T 連子行程(vite、topoi.exe)一起收
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    app.kill('SIGTERM')
  }
}

async function waitForCdp(timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (res.ok) return
    } catch {
      /* 還沒起來,繼續等 */
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error(`等了 ${timeoutMs / 1000}s CDP 都沒就緒(首次 cargo build 可拉長 timeout)`)
}

try {
  // 首次 cargo build 可能要幾分鐘;已有 target/ 時通常 <1 分鐘
  await waitForCdp(10 * 60 * 1000)
  console.log('[desktop-e2e] CDP 就緒,再等 5s 讓 app hydrate…')
  await new Promise((r) => setTimeout(r, 5000))

  const result = spawnSync(
    'npx',
    ['playwright', 'test', 'e2e/desktop-f5.spec.ts'],
    {
      env: { ...process.env, TOPOI_CDP_PORT: String(PORT) },
      shell: true,
      stdio: 'inherit',
    },
  )
  process.exitCode = result.status ?? 1
} catch (err) {
  console.error('[desktop-e2e]', err)
  process.exitCode = 1
} finally {
  console.log('[desktop-e2e] 收掉 tauri:dev')
  killApp()
}
