// DOM 層裡還沒 mount 的卡(G1)第一幀由 canvas 畫,穩定後換 DOM:兩張截圖目視比對長相接不接得上,外加右鍵選單的展開原點。
//   TOPOI_PORT=5177 node scripts/feel-probes/verify-tier.mjs   截圖在 %TEMP%/topoi-feel-probes/tier-08-*.png
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const S = path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(S, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=40`)
await page.waitForSelector('.cardbox-hud')
const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => r())))
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const out = {}
// 先停在遠處的空白(DOM 層、目標區一張都沒 mount),再跳到 0.8:第一幀目標區的卡還在排隊,由 canvas 畫。
// 以前是「從 0.3 上來停在 0.41」,G2 遲滯與第 2 期門檻上移到 0.78 之後,0.41 已經是找路層、不會 mount
await page.evaluate(() => window.__cardboxTest.panToWorld(6000, 6000, 0.9)); await page.waitForTimeout(500)
out.hudAway = await hud()
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.8)); await frame()
out.hudFirstFrame = await hud()
await page.screenshot({ path: S + '/tier-08-canvas.png', clip: { x: 240, y: 100, width: 800, height: 600 } })
await page.waitForTimeout(1500)
out.hudSettled = await hud()
await page.screenshot({ path: S + '/tier-08-dom.png', clip: { x: 240, y: 100, width: 800, height: 600 } })
const count = (h, k) => Number(/^\d+/.exec(h.split(`${k}: `)[1])[0])
out.ok = count(out.hudAway, 'DOM') === 0 && count(out.hudFirstFrame, 'canvas') > 0 && count(out.hudSettled, 'DOM') > 0
// context menu origins
const anyMenu = () => page.evaluate(() => { const m = document.querySelector('.cardbox-canvas-menu, .cardbox-context-menu'); return m ? { cls: m.className, origin: m.style.transformOrigin, computed: getComputedStyle(m).transformOrigin, left: m.style.left, top: m.style.top } : null })
await page.mouse.click(1262, 300, { button: 'right' }); await page.waitForTimeout(300)
out.menuRightEdge = await anyMenu()
await page.keyboard.press('Escape'); await page.waitForTimeout(200)
await page.mouse.click(400, 120, { button: 'right' }); await page.waitForTimeout(300)
out.menuNormal = await anyMenu()
await page.keyboard.press('Escape'); await page.waitForTimeout(200)
console.log(JSON.stringify(out, null, 1))
await browser.close()
