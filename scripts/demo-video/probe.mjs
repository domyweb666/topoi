// 寫錄影腳本前先看一眼現在的畫面:灌示範卡、截圖、列出可點的東西。
//   node scripts/demo-video/probe.mjs [要執行的 JS 檔]
// 給了 JS 檔就 import 它的 default(page, helpers) 來跑,截圖存到 dist-video/probe/。
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SCENE, installHelpers } from './scene.mjs'
import { installStage, sleep } from './recorder.mjs'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = resolve('dist-video')
mkdirSync(`${OUT}/probe`, { recursive: true })

const ctx = await chromium.launchPersistentContext(`${OUT}/profile`, {
  headless: true,
  viewport: null,
  args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--force-device-scale-factor=1.33333', '--window-size=1440,810'],
})
await ctx.addInitScript(() => localStorage.setItem('cardbox.theme', 'light'))
const page = ctx.pages()[0] ?? (await ctx.newPage())
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)))
try {
  await page.goto(BASE + '/')
  await page.waitForFunction(async () => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    return useCardStore.getState().cards.size > 0
  }, null, { timeout: 30000, polling: 300 })
  await installHelpers(page)
  await installStage(page)
  await page.evaluate((scene) => { window.__demo.hydrate(scene); window.__demo.pan(660, 470, 0.62) }, SCENE)
  await sleep(1200)
  const shot = (name) => page.screenshot({ path: `${OUT}/probe/${name}.png` })
  if (process.argv[2]) {
    const mod = await import(pathToFileURL(resolve(process.argv[2])).href)
    await mod.default(page, { shot, sleep, SCENE })
  } else {
    await shot('now')
    const info = await page.evaluate(() => ({
      size: [innerWidth, innerHeight],
      buttons: [...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => {
        const r = b.getBoundingClientRect()
        return `${Math.round(r.x)},${Math.round(r.y)} ${b.className.slice(0, 60)} | ${(b.title || b.getAttribute('aria-label') || '').slice(0, 30)} | ${b.innerText.trim().slice(0, 20)}`
      }),
      inputs: [...document.querySelectorAll('input,textarea')].filter((b) => b.offsetParent).map((b) => `${b.className} | ${b.placeholder}`),
    }))
    console.log(JSON.stringify(info, null, 1))
  }
} finally {
  await ctx.close()
}
