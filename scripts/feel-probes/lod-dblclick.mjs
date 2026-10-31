// 第 2 期:找路層的卡雙擊 / 選取後 Enter → 鏡頭飛到 zoom 1 置中並進編輯。
//   TOPOI_PORT=5177 node scripts/feel-probes/lod-dblclick.mjs
import { chromium } from 'playwright'
const port = process.env.TOPOI_PORT ?? 5173
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${port}/?seed=40`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const editing = () => page.evaluate(() => document.querySelectorAll('[data-editing="true"]').length)
const out = {}
// seed-5 在 (5*320+140, 150) 附近;停在 zoom 0.3,卡片是 canvas 色塊
const cx = 5 * 320 + 140
const cy = 150
await page.evaluate(([x, y]) => window.__cardboxTest.panToWorld(x, y, 0.3), [cx, cy])
await page.waitForTimeout(500)
out.before = { hud: await hud(), editing: await editing() }
await page.mouse.dblclick(640, 400)
await page.waitForTimeout(900)
out.afterDblclick = { hud: await hud(), editing: await editing() }
// Esc 退編輯、再跳回 0.3,點一下選取、按 Enter
await page.keyboard.press('Escape')
await page.waitForTimeout(200)
await page.evaluate(([x, y]) => window.__cardboxTest.panToWorld(x, y, 0.3), [cx, cy])
await page.waitForTimeout(500)
await page.mouse.click(640, 400)
await page.waitForTimeout(200)
out.selectedAfterClick = await page.evaluate(async () => {
  const m = await import('/src/store/selectionStore.ts')
  return Array.from(m.useSelectionStore.getState().selectedIds)
})
await page.keyboard.press('Enter')
await page.waitForTimeout(900)
out.afterEnter = { hud: await hud(), editing: await editing() }
const z = (h) => Number(/zoom: (\d+)%/.exec(h)?.[1] ?? 0)
out.ok = z(out.afterDblclick.hud) === 100 && out.afterDblclick.editing === 1 && z(out.afterEnter.hud) === 100 && out.afterEnter.editing === 1
console.log(JSON.stringify(out, null, 1))
await browser.close()
