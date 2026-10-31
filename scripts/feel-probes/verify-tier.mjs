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
// come from below 0.4 (nothing mounted) so the first frame at 0.41 is canvas-drawn
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.3)); await page.waitForTimeout(500)
out.hudAt03 = await hud()
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.41)); await frame()
out.hudFirstFrame = await hud()
await page.screenshot({ path: S + '/tier-041-canvas.png', clip: { x: 240, y: 100, width: 800, height: 600 } })
await page.waitForTimeout(1500)
out.hudSettled = await hud()
await page.screenshot({ path: S + '/tier-041-dom.png', clip: { x: 240, y: 100, width: 800, height: 600 } })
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
