import { defineConfig, devices } from '@playwright/test'

// Cardbox E2E:跑生產建置 + vite preview,跟真實使用情境最接近
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // 共用 IndexedDB,各 test 獨立 context 但仍序列跑比較穩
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
