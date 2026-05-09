import { defineConfig, devices } from '@playwright/test'

// Cardbox E2E:跑生產建置 + vite preview,跟真實使用情境最接近
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // 共用 IndexedDB,各 test 獨立 context 但仍序列跑比較穩
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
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
    // 用 dev server(中文路徑下 vite build 子進程會 stack overflow)
    command: 'npx vite --port 4180 --strictPort',
    port: 4180,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
