import { defineConfig, devices } from '@playwright/test'

// Cardbox E2E:跑生產建置 + vite preview,跟真實使用情境最接近
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // 各 context 走記憶體 adapter 本就隔離;序列跑是避免共用 preview server 時效能量測互搶資源
  forbidOnly: !!process.env.CI,
  // L19:本機也給 1 次 retry — e2e 還有數十處固定 waitForTimeout,慢機器上偶發假紅
  retries: process.env.CI ? 2 : 1,
  workers: 1,
  reporter: 'list',

  use: {
    baseURL: 'http://localhost:4180',
    trace: 'on-first-retry',
    viewport: { width: 1280, height: 800 },
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: 'npm run build && npx vite preview --port 4180 --strictPort',
    port: 4180,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
