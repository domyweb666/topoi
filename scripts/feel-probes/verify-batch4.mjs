// 手感零星四條的無頭驗證(docs/feel-audit-2026-10-31.md B3 / C6 / C7 / F4)。先 npm run dev,再
// F4(小地圖視框扣側欄)那段 2026-11-02 拿掉:右下角小地圖不掛了,量不到;要找回去看 git log 這支檔
//   TOPOI_PORT=5174 node scripts/feel-probes/verify-batch4.mjs
// 每一項印出 ok / 實測值;ok 全 true 才算過。
import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=40&links=1`)
await page.waitForSelector('.cardbox-hud')

const cam = () =>
  page.evaluate(() => {
    const t = document.querySelector('.cardbox-world').style.transform
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)(?: scale\(([\d.]+)\))?/.exec(t)
    return m ? { x: Number(m[1]), y: Number(m[2]), zoom: m[3] ? Number(m[3]) : 1 } : null
  })
const wheel = (x, y, dy, dx = 0) =>
  page.evaluate(([x, y, dy, dx]) => {
    const el = document.elementFromPoint(x, y)
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaX: dx, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }))
  }, [x, y, dy, dx])
const goto = async (wx, wy, z, wait = 500) => {
  await page.evaluate(([wx, wy, z]) => window.__cardboxTest.panToWorld(wx, wy, z), [wx, wy, z])
  await page.waitForTimeout(wait)
}
const card = (id) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-card="${id}"]`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: parseFloat(el.style.left), top: parseFloat(el.style.top), cx: r.left + r.width / 2, cy: r.top + r.height / 2, sx: r.left, sy: r.top }
  }, id)
const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } }
const near = (a, b, eps = 2) => Math.abs(a - b) <= eps
const guides = () =>
  page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('.cardbox-world > div[style*="z-index: 3000"]'))
    return { total: all.length, plum: all.filter((d) => /rgba\(139, 90, 113/.test(d.getAttribute('style'))).length, red: all.filter((d) => /dashed|239, 68, 68/.test(d.getAttribute('style'))).length }
  })
const out = {}

// ---- C6 拖卡中轉滾輪:zoom 不動、卡片不漂、放手後位移 = 滑鼠位移 ----
await goto(162, 129, 1)
const d0 = await card('seed-0')
const z0 = (await cam()).zoom
await page.mouse.move(d0.sx + 20, d0.sy + 70); await page.mouse.down()
await page.mouse.move(d0.sx + 20 + 60, d0.sy + 70 + 40, { steps: 5 }); await page.waitForTimeout(60)
await wheel(d0.sx + 20 + 60, d0.sy + 70 + 40, -100); await page.waitForTimeout(250)
const zMid = (await cam()).zoom
const dMid = await card('seed-0')
await page.mouse.move(d0.sx + 20 + 120, d0.sy + 70 + 80, { steps: 5 }); await page.waitForTimeout(60)
await page.mouse.up(); await page.waitForTimeout(150)
const d1 = await card('seed-0')
out.wheelLockedWhileDragging = { zoomStart: z0, zoomMid: zMid, midDelta: [+(dMid.left - d0.left).toFixed(1), +(dMid.top - d0.top).toFixed(1)], endDelta: [d1.left - d0.left, d1.top - d0.top], ok: zMid === z0 && near(dMid.left - d0.left, 60, 8) && near(dMid.top - d0.top, 40, 8) && near(d1.left - d0.left, 120, 8) && near(d1.top - d0.top, 80, 8) } // 8 = 吸附門檻 6 加餘裕;C6 真正要擋的是 zoom 一變位移整個重算的那種漂
await esc(2)

// ---- C7 吸附線是藕荷實線,沒有紅虛線 ----
await goto(162, 129, 1)
const a0 = await card('seed-0')
const target = await card('seed-7')
let gMid = null
if (target) {
  const dx = target.left - a0.left + 3 // 差 3px,吸附門檻 6
  await page.mouse.move(a0.sx + 20, a0.sy + 70); await page.mouse.down()
  await page.mouse.move(a0.sx + 20 + dx / 2, a0.sy + 70 + 200, { steps: 5 })
  await page.mouse.move(a0.sx + 20 + dx, a0.sy + 70 + 300, { steps: 5 }); await page.waitForTimeout(100)
  gMid = await guides()
  await page.mouse.up(); await page.waitForTimeout(150)
}
const gAfter = await guides()
out.snapGuidePlum = { mid: gMid, after: gAfter.total, ok: !!gMid && gMid.total > 0 && gMid.plum === gMid.total && gMid.red === 0 && gAfter.total === 0 }
await esc(2)

// ---- B3 沒選取時方向鍵平移 40px、Shift 三分之一可見視口;有選取時仍是微移 ----
await goto(300, 180, 1)
await esc(2)
// 焦點若還停在卡片根節點,→ 是進工具列(2026-10-31 的鍵盤路),之後的鍵全落在按鈕上;真人點過白板空白處焦點就回 body
await page.evaluate(() => document.activeElement?.blur?.())
const focus0 = await page.evaluate(() => ({ active: document.activeElement?.tagName + '.' + (document.activeElement?.className ?? ''), sel: document.querySelectorAll('.cardbox-card.is-lifted:not([data-editing="true"])').length, editing: document.querySelector('[data-editing="true"]')?.dataset.card ?? null }))
const k0 = await cam()
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60)
const k1 = await cam()
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60)
const k2 = await cam()
await page.keyboard.press('Shift+ArrowLeft'); await page.waitForTimeout(60)
const k3 = await cam()
await page.keyboard.press('Shift+ArrowUp'); await page.waitForTimeout(60)
const k4 = await cam()
await goto(162, 129, 1) // 平移完 seed-0 可能跑到邊上,先把它擺回中間再點
const n0 = await card('seed-0')
await page.mouse.click(n0.cx, n0.cy); await esc(1)
const focus1 = await page.evaluate(() => ({ active: document.activeElement?.tagName + '.' + (document.activeElement?.className ?? ''), sel: document.querySelectorAll('.cardbox-card.is-lifted:not([data-editing="true"])').length, editing: document.querySelector('[data-editing="true"]')?.dataset.card ?? null }))
const k5 = await cam()
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60)
const n1 = await card('seed-0')
const k6 = await cam()
out.arrowPan = {
  focus0, focus1, right: k1.x - k0.x, down: k2.y - k1.y, shiftLeft: k3.x - k2.x, shiftUp: k4.y - k3.y, nudgeWithSelection: n1.top - n0.top, camDuringNudge: k6.x - k5.x,
  ok: k1.x - k0.x === -40 && k2.y - k1.y === -40 && k3.x - k2.x === Math.round(1280 / 3) && k4.y - k3.y === Math.round((800 - 52) / 3) && n1.top - n0.top === 1 && k6.x === k5.x && k6.y === k5.y,
}
await esc(2)

const allOk = Object.values(out).every((v) => typeof v !== 'object' || v === null || v.ok !== false)
console.log(JSON.stringify(out, null, 1))
console.log(allOk ? 'ALL OK' : 'FAILED: ' + Object.entries(out).filter(([, v]) => v && typeof v === 'object' && v.ok === false).map(([k]) => k).join(', '))
await browser.close()
