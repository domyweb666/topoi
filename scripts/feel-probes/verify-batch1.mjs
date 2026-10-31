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
const zoomOf = () => page.evaluate(() => { const m = /scale\(([\d.]+)\)/.exec(document.querySelector('.cardbox-world').style.transform); return m ? Number(m[1]) : 1 })
// ctrl 可選:模擬 pinch(瀏覽器把 pinch 合成 ctrlKey=true 的 wheel)。2026-11-01 A5 起小 delta 的無修飾鍵 wheel 會被當觸控板捲動 = 平移,
// 第一批那個「連送 20 個 3% 的縮放」情境改用 pinch 來送
const wheel = (x, y, dy, ctrl = false) => page.evaluate(([x, y, dy, ctrl]) => { const el = document.elementFromPoint(x, y); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, ctrlKey: ctrl, bubbles: true, cancelable: true })); return el.tagName + '.' + el.className }, [x, y, dy, ctrl])
const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => r())))
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const out = {}

// a. low zoom, 20 small (3%) wheel events
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.1)); await frame(); await frame()
const z0 = await zoomOf()
for (let i = 0; i < 20; i++) { await wheel(200, 600, 20, true); await frame() }
await frame()
out.lowZoomSmallSteps = { before: z0, after: await zoomOf(), expectedIfNoLoss: +(0.1 * Math.pow(Math.exp(-20 * 0.0015), 20)).toFixed(4) }

// d. 100% magnet: from 0.93 one notch in crosses 1 -> stop at 1; next notch leaves
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.93)); await frame(); await frame()
// 2026-11-01 第二批起一格滾輪走平滑逼近(150ms 內走完),所以等 250ms 再讀
await wheel(200, 600, -100); await page.waitForTimeout(250)
const atMagnet = await zoomOf()
await wheel(200, 600, -100); await page.waitForTimeout(250)
out.magnet = { from: 0.93, afterOneNotch: atMagnet, afterSecondNotch: await zoomOf() }

// b. wheel over an editing card (auto-height, cannot scroll) must now zoom the board
await page.evaluate(() => window.__cardboxTest.panToWorld(162, 129, 1)); await page.waitForTimeout(700)
const box = await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
await page.mouse.click(box.x, box.y); await page.waitForTimeout(400)
out.editingAfterClick = await page.evaluate(() => document.querySelector('[data-card="seed-0"]')?.dataset.editing)
const zBefore = await zoomOf()
const target = await wheel(box.x, box.y, 100); await frame(); await frame()
out.wheelOverEditingCard = { target, before: zBefore, after: await zoomOf() }

// c. Ctrl+Enter while editing, mouse far away from the card -> fullscreen (one handler, no hover dependence)
await page.mouse.move(40, 760)
await page.keyboard.press('Control+Enter'); await page.waitForTimeout(300)
out.ctrlEnterMouseAway = { fullscreen: await page.evaluate(() => !!document.querySelector('.cardbox-fullscreen-overlay')) }
await page.keyboard.press('Escape'); await page.waitForTimeout(200)
await page.keyboard.press('Escape'); await page.waitForTimeout(200)

// h. bubble menu label is Chinese
await page.evaluate(() => window.__cardboxTest.panToWorld(162, 129, 1)); await page.waitForTimeout(500)
const box2 = await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
await page.mouse.click(box2.x, box2.y); await page.waitForTimeout(300)
await page.keyboard.press('Shift+End'); await page.waitForTimeout(300)
const label = await page.evaluate(() => document.querySelector('.cardbox-bubble-block')?.textContent ?? null)
out.bubbleLabel = { raw: label, isChineseText: label === '\u6587\u5B57\u25BE' || label === '\u6587\u5B57' }
await page.keyboard.press('Escape'); await page.waitForTimeout(200)
await page.keyboard.press('Escape'); await page.waitForTimeout(200)

// g. drag at zoom 0.45 -> placement rounded on release
await page.evaluate(() => window.__cardboxTest.panToWorld(162, 129, 0.45)); await page.waitForTimeout(900)
const b2 = await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 70, left: el.style.left, top: el.style.top } })
if (b2) {
  await page.mouse.move(b2.x, b2.y); await page.mouse.down()
  await page.mouse.move(b2.x + 15, b2.y + 10, { steps: 3 })
  await page.mouse.move(b2.x + 33, b2.y + 21, { steps: 3 })
  await page.waitForTimeout(60); await page.mouse.up(); await page.waitForTimeout(250)
}
out.dragRounding = { before: b2 && { left: b2.left, top: b2.top }, after: await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"]'); return el ? { left: el.style.left, top: el.style.top } : null }) }
await page.keyboard.press('Escape'); await page.waitForTimeout(150)

// f. context menu transform-origin (normal vs pushed in from bottom-right)
const anyMenu = () => page.evaluate(() => { const m = document.querySelector('.cardbox-canvas-menu, .cardbox-context-menu'); return m ? { cls: m.className, origin: m.style.transformOrigin, computed: getComputedStyle(m).transformOrigin, left: m.style.left, top: m.style.top } : null })
// 右下角是小地圖(沒有右鍵選單),改按右緣中段:選單被右邊推回來
await page.mouse.click(1270, 430, { button: 'right' }); await page.waitForTimeout(300)
out.menuBottomRight = await anyMenu()
await page.keyboard.press('Escape'); await page.waitForTimeout(200)
await page.mouse.click(640, 400, { button: 'right' }); await page.waitForTimeout(300)
out.menuNormal = await anyMenu()
await page.keyboard.press('Escape'); await page.waitForTimeout(200)

// e. tier alignment: same zoom 0.41, first frame (mostly canvas-drawn) vs settled (DOM)
await page.evaluate(() => window.__cardboxTest.panToWorld(300, 180, 0.41)); await frame()
out.hudFirstFrame = await hud()
await page.screenshot({ path: S + '/tier-041-canvas.png', clip: { x: 240, y: 100, width: 800, height: 600 } })
await page.waitForTimeout(1500)
out.hudSettled = await hud()
await page.screenshot({ path: S + '/tier-041-dom.png', clip: { x: 240, y: 100, width: 800, height: 600 } })

console.log(JSON.stringify(out, null, 1))
await browser.close()
