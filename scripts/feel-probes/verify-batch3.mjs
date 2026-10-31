// 手感第三批的無頭驗證(docs/feel-audit-2026-10-31.md 第三批)。先 npm run dev,再
//   TOPOI_PORT=5174 node scripts/feel-probes/verify-batch3.mjs
// 每一項印出 ok / 實測值;ok 全 true 才算過。3b(筆記卡三格)另見 verify-note-tier.mjs(截圖目視)
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const S = path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(S, { recursive: true })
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
    return { left: parseFloat(el.style.left), top: parseFloat(el.style.top), h: parseFloat(el.style.height), cx: r.left + r.width / 2, cy: r.top + r.height / 2, sx: r.left, sy: r.top, sw: r.width, sh: r.height, editing: el.dataset.editing === 'true', selected: el.classList.contains('is-lifted') && el.dataset.editing !== 'true', collapsed: el.dataset.collapsed }
  }, id)
const selectedIds = () => page.evaluate(() => Array.from(document.querySelectorAll('.cardbox-card.is-lifted:not([data-editing="true"])')).map((e) => e.dataset.card))
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const domCount = async () => Number(/DOM: (\d+)/.exec(await hud())[1])
const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } }
const near = (a, b, eps = 2) => Math.abs(a - b) <= eps
const out = {}

// ---- A5 滾輪來源:觸控板樣的事件(小 delta、帶 deltaX)= 平移;一格滾輪(100)= 縮放 ----
await goto(300, 180, 0.5)
const c0 = await cam()
for (let i = 0; i < 5; i++) { await wheel(640, 420, 12, 3); await page.waitForTimeout(20) }
await page.waitForTimeout(150)
const c1 = await cam()
await wheel(640, 420, -100); await page.waitForTimeout(250)
const c2 = await cam()
out.wheelSource = { touchpadDelta: [c1.x - c0.x, c1.y - c0.y], zoomAfterTouchpad: c1.zoom, zoomAfterNotch: c2.zoom, ok: c1.zoom === c0.zoom && near(c1.x - c0.x, -15, 0.01) && near(c1.y - c0.y, -60, 0.01) && c2.zoom > c1.zoom }

// ---- D1 框選邊拖邊亮 + Shift 加選:DOM 層(0.85)看卡片的 .is-lifted;找路層(0.5,沒有 DOM 卡,
// 選取框是 canvas 畫的)直接讀 selectionStore。dev server 的模組實例跟 app 同一份,前提是這兩個 store 沒被 HMR 換過
// (換過的話 placements 讀到 0 張,下面的 ok 會是 false,不會假綠) ----
const storeSelectedIds = () =>
  page.evaluate(async () => Array.from((await import('/src/store/selectionStore.ts')).useSelectionStore.getState().selectedIds))
// 起手點:白板空白處 = elementFromPoint 是 canvas(沒有群組框、HUD 之類的 DOM 蓋著),而且不在任何卡片的螢幕矩形裡。
// 找路層的卡沒有 DOM,只看 elementFromPoint 會把卡片當空白,按下去變成拖卡
const emptyPoint = (fromBottomRight) =>
  page.evaluate(async (fromBottomRight) => {
    const { placements } = (await import('/src/store/cardStore.ts')).useCardStore.getState()
    const t = document.querySelector('.cardbox-world').style.transform
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)(?: scale\(([\d.]+)\))?/.exec(t)
    const cx = Number(m[1]), cy = Number(m[2]), z = m[3] ? Number(m[3]) : 1
    const rect = document.querySelector('.cardbox-world').parentElement.getBoundingClientRect()
    const onCard = (x, y) => {
      for (const p of placements.values()) {
        const sx = rect.left + p.x * z + cx, sy = rect.top + p.y * z + cy
        if (x >= sx - 4 && x <= sx + p.width * z + 4 && y >= sy - 4 && y <= sy + (p.collapsed ? 42 : p.height) * z + 4) return true
      }
      return false
    }
    const ys = [], xs = []
    for (let y = 100; y < 760; y += 20) ys.push(y)
    for (let x = 40; x < 1240; x += 20) xs.push(x)
    if (fromBottomRight) { ys.reverse(); xs.reverse() }
    for (const y of ys) for (const x of xs) {
      const el = document.elementFromPoint(x, y)
      if (el && el.classList.contains('cardbox-canvas') && !onCard(x, y)) return { x, y, cards: placements.size }
    }
    return null
  }, fromBottomRight)
const boxSelect = async (zoom, readSel) => {
  await goto(300, 180, zoom)
  const empty = await emptyPoint(false)
  await page.mouse.move(empty.x, empty.y); await page.mouse.down()
  // 框要蓋到卡片區:seed-0(world 0,0)在畫面中央偏左上
  await page.mouse.move(720, 520, { steps: 6 }); await page.waitForTimeout(80)
  const midSel = await readSel()
  const midBox = await page.evaluate(() => { const b = document.querySelector('.cardbox-box-select'); return b ? { w: parseFloat(b.style.width), h: parseFloat(b.style.height) } : null })
  await page.mouse.up(); await page.waitForTimeout(100)
  const endSel = await readSel()
  // Shift 框選另一塊:聯集
  const empty2 = await emptyPoint(true)
  await page.keyboard.down('Shift')
  await page.mouse.move(empty2.x, empty2.y); await page.mouse.down()
  await page.mouse.move(empty2.x - 300, empty2.y - 200, { steps: 6 }); await page.waitForTimeout(80)
  await page.mouse.up(); await page.keyboard.up('Shift'); await page.waitForTimeout(100)
  const unionSel = await readSel()
  await esc(2)
  const keptFirst = endSel.every((id) => unionSel.includes(id))
  return { tier: await hud().then((h) => /DOM: (\d+)/.exec(h)[1] === '0' ? 'canvas' : 'dom'), start: empty, midBox, midSelected: midSel.length, endSelected: endSel.length, afterShiftBox: unionSel.length, keptFirst, ok: empty.cards > 0 && midSel.length > 0 && midSel.length === endSel.length && unionSel.length >= endSel.length && keptFirst }
}
out.boxSelectLive = await boxSelect(0.85, selectedIds)
out.boxSelectLiveWayfinding = await boxSelect(0.5, storeSelectedIds)

// ---- B2 拖卡到右緣自動平移:相機往左捲、卡片一直在游標底下 ----
await goto(162, 129, 1)
let s = await card('seed-0')
await page.mouse.move(s.sx + 20, s.sy + 70); await page.mouse.down()
await page.mouse.move(s.sx + 60, s.sy + 90, { steps: 4 })
await page.mouse.move(1270, 430, { steps: 8 }) // 貼右緣(可見區右邊 10px 內)
const camA = await cam()
await page.waitForTimeout(400)
const camB = await cam()
const underCursor = await card('seed-0')
await page.mouse.move(1000, 430, { steps: 4 }); await page.waitForTimeout(100) // 離開邊緣,停下
const camC = await cam()
await page.waitForTimeout(200)
const camD = await cam()
await page.mouse.up(); await page.waitForTimeout(200)
out.edgeAutoPan = { camShiftWhileHeld: +(camB.x - camA.x).toFixed(1), stoppedAfterLeaving: +(camD.x - camC.x).toFixed(1), cardLeftOfCursor: underCursor && +(1270 - underCursor.sx).toFixed(1), ok: camB.x < camA.x - 50 && near(camD.x, camC.x, 1) && underCursor !== null && near(1270 - underCursor.sx, 40, 25) }
await page.keyboard.press('Control+z'); await esc(2)

// ---- C3 拖進群組時框框亮 ----
await goto(162, 129, 1)
s = await card('seed-1')
await page.mouse.click(s.cx, s.cy); await esc(1) // 選取 seed-1
await page.keyboard.press('Control+g'); await page.waitForTimeout(300) // 用選取建群組
const sec = await page.evaluate(() => { const el = document.querySelector('[data-section]'); if (!el) return null; const r = el.getBoundingClientRect(); return { id: el.dataset.section, outline: el.style.outline, cx: r.left + r.width / 2, cy: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height } })
await esc(2)
s = await card('seed-0')
const secInfo = sec
let outlineMid = null, outlineAfter = null
if (secInfo) {
  await page.mouse.move(s.sx + 20, s.sy + 70); await page.mouse.down()
  // 把 seed-0 的中心拖到群組中心
  await page.mouse.move(s.sx + 20 + (secInfo.cx - s.cx), s.sy + 70 + (secInfo.cy - s.cy), { steps: 10 }); await page.waitForTimeout(100)
  outlineMid = await page.evaluate((id) => document.querySelector(`[data-section="${id}"]`)?.style.outline, secInfo.id)
  await page.mouse.up(); await page.waitForTimeout(150)
  outlineAfter = await page.evaluate((id) => document.querySelector(`[data-section="${id}"]`)?.style.outline, secInfo.id)
}
out.sectionDropHighlight = { section: secInfo && { id: secInfo.id, outlineIdle: secInfo.outline }, outlineMid, outlineAfter, ok: !!secInfo && /2px/.test(outlineMid ?? '') && !/2px/.test(outlineAfter ?? '') }
await page.keyboard.press('Control+z'); await esc(2)

// ---- C4 多選拖曳:整組一起動、吸附線會出現(把整組左緣對到另一張卡的左緣) ----
await goto(162, 129, 1)
const a0 = await card('seed-0')
const b0 = await card('seed-1')
await page.mouse.click(a0.cx, a0.cy); await esc(1)
const selStep1 = await selectedIds()
await page.keyboard.down('Control'); await page.mouse.click(b0.cx, b0.cy); await page.keyboard.up('Control'); await page.waitForTimeout(100)
const selBefore = await selectedIds()
const ctrlProbe = { selStep1, selStep2: selBefore }
const target = await card('seed-7') // 下一排第一張(7 欄一排):把整組的左緣拉到它左緣附近
let guidesMid = null
if (target) {
  const dx = target.left - Math.min(a0.left, b0.left) + 3 // 差 3px,吸附門檻 6
  await page.mouse.move(a0.sx + 20, a0.sy + 70); await page.mouse.down()
  await page.mouse.move(a0.sx + 20 + dx / 2, a0.sy + 70 + 200, { steps: 5 })
  await page.mouse.move(a0.sx + 20 + dx, a0.sy + 70 + 300, { steps: 5 }); await page.waitForTimeout(100)
  guidesMid = await page.evaluate(() => document.querySelectorAll('.cardbox-world > div[style*="rgba(139, 90, 113"]').length)
  await page.mouse.up(); await page.waitForTimeout(150)
}
const a1 = await card('seed-0')
const b1 = await card('seed-1')
// 放手各自取整(roundPlacements),兩張的位移可以差 1px 內;吸附到的左緣也可能是小數,取整後差 0.5 內
out.multiDragSnap = { ctrlProbe, selectedBefore: selBefore.length, movedTogether: a1 && b1 && near(a1.left - a0.left, b1.left - b0.left, 1) && near(a1.top - a0.top, b1.top - b0.top, 1), snappedLeft: a1 && target && near(Math.min(a1.left, b1.left), target.left, 0.5), guidesMid, ok: selBefore.length === 2 && !!a1 && !!b1 && near(a1.left - a0.left, b1.left - b0.left, 1) && guidesMid > 0 }
await page.keyboard.press('Control+z'); await esc(2)

// ---- D5 選中的卡露出角把手 ----
await goto(162, 129, 1)
s = await card('seed-0')
await page.mouse.click(s.cx, s.cy); await esc(1)
const handle = await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"] .cardbox-resize-se'); const cs = getComputedStyle(el, '::after'); return { content: cs.content, w: cs.width, radius: cs.borderRadius } })
await esc(1)
const handleIdle = await page.evaluate(() => { const el = document.querySelector('[data-card="seed-0"] .cardbox-resize-se'); return getComputedStyle(el, '::after').content })
out.cornerHandles = { selected: handle, unselectedContent: handleIdle, ok: handle.content === '""' && handle.w === '8px' && handleIdle === 'none' }

// ---- D6 連線 hover 與右鍵選單(反轉 / 選兩端 / 刪除) ----
// 第 2 期之後只有 DOM 層(0.78 以上)掛 SVG 連線,找路層的線不給點,所以在 0.85 測
await goto(300, 180, 0.85)
// 挑一條「中點在畫面上、而且沒被卡片蓋住」的線(連線畫在卡片底下,蓋住的點 hover 不到)
const linkPt = await page.evaluate(() => {
  for (const g of document.querySelectorAll('g[data-link]')) {
    const path = g.querySelector('path')
    const len = path.getTotalLength()
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const p = path.getPointAtLength(len * t)
      const m = path.getScreenCTM()
      const x = m.a * p.x + m.c * p.y + m.e
      const y = m.b * p.x + m.d * p.y + m.f
      if (x < 20 || y < 70 || x > window.innerWidth - 20 || y > window.innerHeight - 20) continue
      const hit = document.elementFromPoint(x, y)
      if (hit?.closest('g[data-link]')?.dataset.link === g.dataset.link) return { id: g.dataset.link, x, y, d: path.getAttribute('d') }
    }
  }
  return null
})
// 找不到可以 hover 的線算失敗:以前回 found: false 不帶 ok,整項被靜默跳過
let linkOut = { found: !!linkPt, ok: false }
if (linkPt) {
  await page.mouse.move(linkPt.x, linkPt.y); await page.waitForTimeout(100)
  const hovered = await page.evaluate((id) => { const g = document.querySelector(`g[data-link="${id}"]`); const vis = g.querySelector('path:last-child'); return { strokeWidth: getComputedStyle(vis).strokeWidth, stroke: getComputedStyle(vis).stroke, at: document.elementFromPoint(window.__px ?? 0, 0)?.tagName } }, linkPt.id)
  await page.mouse.click(linkPt.x, linkPt.y, { button: 'right' }); await page.waitForTimeout(250)
  const menu = await page.evaluate(() => Array.from(document.querySelectorAll('.cardbox-link-menu button')).map((b) => b.textContent.trim()))
  const dBefore = linkPt.d
  await page.evaluate(() => { Array.from(document.querySelectorAll('.cardbox-link-menu button')).find((b) => b.textContent.includes('反轉'))?.click() })
  await page.waitForTimeout(150)
  const dAfter = await page.evaluate((id) => document.querySelector(`g[data-link="${id}"] path`)?.getAttribute('d'), linkPt.id)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  const dUndo = await page.evaluate((id) => document.querySelector(`g[data-link="${id}"] path`)?.getAttribute('d'), linkPt.id)
  await page.mouse.click(linkPt.x, linkPt.y, { button: 'right' }); await page.waitForTimeout(250)
  await page.evaluate(() => { Array.from(document.querySelectorAll('.cardbox-link-menu button')).find((b) => b.textContent.includes('兩端'))?.click() })
  await page.waitForTimeout(150)
  // 讀 store 不讀 .is-lifted:另一端的卡可能在視口外或還沒 mount
  const ends = await storeSelectedIds()
  await esc(1)
  await page.mouse.click(linkPt.x, linkPt.y, { button: 'right' }); await page.waitForTimeout(250)
  await page.evaluate(() => { Array.from(document.querySelectorAll('.cardbox-link-menu button')).find((b) => b.textContent.includes('刪除'))?.click() })
  await page.waitForTimeout(150)
  const gone = await page.evaluate((id) => !document.querySelector(`g[data-link="${id}"]`), linkPt.id)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  const back = await page.evaluate((id) => !!document.querySelector(`g[data-link="${id}"]`), linkPt.id)
  const reversedStart = dBefore.split(' ')[1], reversedEnd = dAfter?.split(' ').pop()
  linkOut = { found: true, hovered, menu, reversed: dAfter !== dBefore && reversedStart === reversedEnd, undoRestored: dUndo === dBefore, endsSelected: ends.length, deleted: gone, undoDelete: back }
  linkOut.ok = hovered.strokeWidth === '2.2px' && menu.length === 3 && linkOut.reversed && linkOut.undoRestored && ends.length === 2 && gone && back
}
out.linkInteractions = linkOut
await esc(2)

// ---- F3 摺疊 / 展開高度動畫 ----
await goto(162, 129, 1)
s = await card('seed-0')
await page.mouse.click(s.cx, s.cy); await page.waitForTimeout(200)
await page.keyboard.press('Control+Shift+Enter')
await page.waitForTimeout(80)
const midH = await page.evaluate(() => document.querySelector('[data-card="seed-0"]').getBoundingClientRect().height)
await page.waitForTimeout(300)
const endH = await page.evaluate(() => document.querySelector('[data-card="seed-0"]').getBoundingClientRect().height)
const collapsedAttr = (await card('seed-0')).collapsed
// 摺疊後的 bounding rect 是 42 + 上下 2px 邊框 = 46
out.collapseAnimation = { startH: s.sh, midH: +midH.toFixed(1), endH, collapsed: collapsedAttr, ok: midH > 46 + 10 && midH < s.sh - 10 && near(endH, 46, 2) }
await page.keyboard.press('Control+Shift+Enter'); await page.waitForTimeout(300)
await esc(2)

// ---- G2 遲滯(第 2 期門檻 0.42 → 0.75,遲滯 0.72 / 0.78):0.9 → 0.75 仍有 DOM;0.70 沒有;回 0.76 仍沒有;0.8 有 ----
await goto(300, 180, 0.9, 600)
const d50 = await domCount()
await goto(300, 180, 0.75, 600)
const d39 = await domCount()
await goto(300, 180, 0.7, 600)
const d37 = await domCount()
await goto(300, 180, 0.76, 600)
const d41 = await domCount()
await goto(300, 180, 0.8, 800)
const d43 = await domCount()
out.tierHysteresis = { d90: d50, d75: d39, d70: d37, d76: d41, d80: d43, ok: d50 > 1 && d39 > 1 && d37 === 0 && d41 === 0 && d43 > 1 }

// ---- G3 mount 預算會動(平移一段讓卡片陸續進來;DOM 層現在從 0.78 起) ----
await goto(1600, 1600, 0.9, 600)
const budget0 = await page.evaluate(() => window.__cardboxTest.mountBudget())
await page.evaluate(() => new Promise((r) => { let n = 0; const step = () => { window.__cardboxTest.panBy(-10, -6); if (++n < 120) requestAnimationFrame(step); else r() }; requestAnimationFrame(step) }))
await page.waitForTimeout(300)
const budget1 = await page.evaluate(() => window.__cardboxTest.mountBudget())
out.mountBudget = { before: budget0, afterPan: budget1, ok: budget1 >= 1 && budget1 <= 6 }

// ---- G1 zoom 0.9 平移中截圖:排隊中的卡在 canvas 層有字(目視;第 2 期後 DOM 層從 0.78 起) ----
await goto(1600, 1600, 0.9, 600)
await page.evaluate(() => { let n = 0; const step = () => { window.__cardboxTest.panBy(-14, -8); if (++n < 40) requestAnimationFrame(step) }; requestAnimationFrame(step) })
await page.waitForTimeout(120)
await page.screenshot({ path: path.join(S, 'g1-midpan.png') })
out.g1Screenshot = path.join(S, 'g1-midpan.png')

const allOk = Object.values(out).every((v) => typeof v !== 'object' || v === null || v.ok !== false)
console.log(JSON.stringify(out, null, 1))
console.log(allOk ? 'ALL OK' : 'FAILED: ' + Object.entries(out).filter(([, v]) => v && typeof v === 'object' && v.ok === false).map(([k]) => k).join(', '))
await browser.close()
