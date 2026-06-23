// 專屬 vitest 設定 — 只跑 src 下的單元測試。
//
// 為什麼需要這檔:沒有它時 vitest 用預設 include(**/*.{test,spec}.*),會把
// e2e/*.spec.ts(那是 Playwright 測試)也抓進來,於是噴整批
// "Playwright Test did not expect test() to be called here" 紅字。
// e2e 由 `npm run test:e2e`(playwright test,testDir: ./e2e)負責,與 vitest 完全分開。
//
// 放在 vitest.config.ts 而非塞進 vite.config:vitest 解析優先序 vitest.config > vite.config,
// 既不受 repo 內 vite.config.js / vite.config.ts 兩份並存影響,也不會動到 dev/build 行為。
//
// 不 import vitest/config 的 defineConfig:本專案 vitest 經 npx 執行、未裝進 node_modules,
// 設定檔在專案目錄被 Node ESM 載入時無法解析 'vitest' 套件(ERR_MODULE_NOT_FOUND)。
// vitest 直接讀 default export 的 test 欄位,defineConfig 只是型別 helper,省掉即可。
export default {
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['e2e/**', 'dist*/**', 'node_modules/**'],
  },
}
