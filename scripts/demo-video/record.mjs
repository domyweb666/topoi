// 錄展示影片畫面。先產 manifest(配音長度),再開 dev server:
//   BASE_URL=http://localhost:5173 node scripts/demo-video/record.mjs
// ONLY=seg1 或 ONLY=seg2 只錄其中一段(試錄用)。鏡頭內容在 shots1.mjs / shots2.mjs。
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SCENE, installHelpers } from './scene.mjs'
import { Recorder, installStage, sleep } from './recorder.mjs'
import { seg1 } from './shots1.mjs'
import { seg2 } from './shots2.mjs'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = resolve('dist-video')
const ONLY = process.env.ONLY
const manifest = JSON.parse(readFileSync(`${OUT}/manifest.json`, 'utf8'))
mkdirSync(`${OUT}/probe`, { recursive: true })

const ctx = await chromium.launchPersistentContext(`${OUT}/profile`, {
  headless: true,
  viewport: null,
  args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--force-device-scale-factor=1.33333', '--window-size=1440,810'],
})
await ctx.addInitScript(() => localStorage.setItem('cardbox.theme', 'light'))
const page = ctx.pages()[0] ?? (await ctx.newPage())
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)))
const rec = new Recorder(OUT, manifest)

// 章節卡:切開每一段。換場(含灌卡片的卡頓)藏在卡片後面
const CHAPTER_HOLD = 1500
const CH = (title, sub) => `<div class="chapter">${title}<small>${sub}</small></div>`

const k = {
  page, ctx, rec, CH, CHAPTER_HOLD,
  // seg1 結束時的白板狀態,seg2 接著用;只錄 seg2 時退回原始示範卡
  boardState: SCENE,
  card: (id) => page.locator(`[data-card="${id}"]`),
  stage: {
    show: (html, instant = false) => page.evaluate(([h, i]) => window.__stage.show(h, i), [html, instant]),
    hide: () => page.evaluate(() => window.__stage.hide()),
    title: (on) => page.evaluate((v) => window.__stage.title(v), on),
    keys: (list) => page.evaluate((l) => window.__stage.keys(l), list),
    uncover: () => page.evaluate(() => window.__stage.uncover()),
  },
  async boot(scene, x, y, z) {
    await page.goto(BASE + '/')
    // 不能等 [data-card]:profile 記得上次的鏡頭位置,歡迎卡可能都在視口外,DOM 上一張也沒有
    await page.waitForFunction(async () => {
      const { useCardStore } = await import('/src/store/cardStore.ts')
      return useCardStore.getState().cards.size > 0
    }, null, { timeout: 30000, polling: 300 })
    await installHelpers(page)
    await installStage(page)
    await page.evaluate(({ scene, x, y, z }) => { window.__demo.hydrate(scene); window.__demo.pan(x, y, z) }, { scene, x, y, z })
    await page.mouse.move(720, 500)
    await sleep(1500)
  },
  async chapter(title, sub, fn) {
    await k.stage.show(CH(title, sub))
    const t0 = Date.now()
    await sleep(550)
    if (fn) await fn()
    await sleep(Math.max(0, 550 + CHAPTER_HOLD - (Date.now() - t0)))
    await k.stage.hide()
    await sleep(600)
  },
}

try {
  if (ONLY !== 'seg2') await seg1(k)
  if (ONLY !== 'seg1') await seg2(k)
  await rec.finish()
} catch (e) {
  await page.screenshot({ path: `${OUT}/probe/fail.png` }).catch(() => {})
  console.error(String(e.stack || e).slice(0, 900))
  process.exitCode = 1
} finally {
  await ctx.close()
}
