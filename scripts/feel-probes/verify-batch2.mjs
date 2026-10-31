// 手感第二批的無頭驗證(docs/feel-audit-2026-10-31.md 第二批)。先 npm run dev,再
//   TOPOI_PORT=5174 node scripts/feel-probes/verify-batch2.mjs
// 每一項印出 ok / 實測值;ok 全 true 才算過。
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

const cam = () =>
  page.evaluate(() => {
    const t = document.querySelector('.cardbox-world').style.transform
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)(?: scale\(([\d.]+)\))?/.exec(t)
    return m ? { x: Number(m[1]), y: Number(m[2]), zoom: m[3] ? Number(m[3]) : 1 } : null
  })
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
const wheel = (x, y, dy) =>
  page.evaluate(([x, y, dy]) => {
    const el = document.elementFromPoint(x, y)
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }))
  }, [x, y, dy])
const goto = async (wx, wy, z, wait = 500) => {
  await page.evaluate(([wx, wy, z]) => window.__cardboxTest.panToWorld(wx, wy, z), [wx, wy, z])
  await page.waitForTimeout(wait)
}
const card = (id) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-card="${id}"]`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return {
      left: parseFloat(el.style.left), top: parseFloat(el.style.top),
      cx: r.left + r.width / 2, cy: r.top + r.height / 2, sx: r.left, sy: r.top,
      editing: el.dataset.editing === 'true',
      selected: el.classList.contains('is-lifted') && el.dataset.editing !== 'true',
      cls: el.className,
      opacity: getComputedStyle(el).opacity,
    }
  }, id)
const editingId = () => page.evaluate(() => document.querySelector('[data-editing="true"]')?.dataset.card ?? null)
const selectedIds = () =>
  page.evaluate(() => Array.from(document.querySelectorAll('.cardbox-card.is-lifted:not([data-editing="true"])')).map((e) => e.dataset.card))
const cardCount = () => page.evaluate(() => document.querySelectorAll('.cardbox-card').length)
const bodyHas = (c) => page.evaluate((c) => document.body.classList.contains(c), c)
const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } }
const near = (a, b, eps = 2) => Math.abs(a - b) <= eps
const out = {}

// ---- A1 搜尋 Enter 跳卡:不是一幀到位;落地後 zoom=1、卡片置中於可見白板區、進入編輯 ----
// 跳兩次:?seed= 的假 placement 高度(200–360)跟真實內容高度差很多,第一次 mount 才 fit 成真的,
// 所以置中只看第二次;「不是一幀到位」兩次都看
const searchJump = async () => {
  await goto(300, 180, 0.1)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('安全邊際')
  await page.waitForSelector('.cardbox-search-result')
  await page.waitForTimeout(200)
  const hitCount = await page.evaluate(() => document.querySelectorAll('.cardbox-search-result').length)
  await page.keyboard.press('Enter')
  await frame()
  const camMid = await cam()
  await page.waitForTimeout(600)
  const camEnd = await cam()
  const id = await editingId()
  const c = id ? await card(id) : null
  await esc(2)
  return { hitCount, firstFrameZoom: camMid?.zoom, endZoom: camEnd?.zoom, editing: id, cardCenter: c && [Math.round(c.cx), Math.round(c.cy)], notOneFrame: !!camMid && camMid.zoom > 0.1 && camMid.zoom < 0.999 }
}
const j1 = await searchJump()
const j2 = await searchJump()
out.searchJump = {
  first: j1, second: j2, expectCenter: [640, 426],
  ok: j1.notOneFrame && j2.notOneFrame && j2.endZoom === 1 && !!j2.editing && !!j2.cardCenter && near(j2.cardCenter[0], 640) && near(j2.cardCenter[1], 426),
}

// ---- A2 一格滾輪平滑 + 100% 磁鐵 ----
await goto(300, 180, 0.5)
const z0 = (await cam()).zoom
await wheel(200, 600, -100)
await frame()
const z1 = (await cam()).zoom
await page.waitForTimeout(250)
const z2 = (await cam()).zoom
const targetZ = 0.5 * Math.exp(0.15)
out.wheelSmooth = { start: z0, nextFrame: z1, after250ms: z2, target: +targetZ.toFixed(4), ok: z1 > z0 && z1 < targetZ - 0.005 && near(z2, targetZ, 0.002) }
await goto(300, 180, 0.93)
await wheel(200, 600, -100); await page.waitForTimeout(250)
const m1 = (await cam()).zoom
await wheel(200, 600, -100); await page.waitForTimeout(250)
const m2 = (await cam()).zoom
out.magnet = { from: 0.93, afterOneNotch: m1, afterSecondNotch: m2, ok: m1 === 1 && near(m2, 1.1618, 0.002) }

// ---- B1 空白鍵 + 左鍵拖曳平移:空白處與卡片上都平移、卡片不動、body class 跟著按放 ----
await goto(162, 129, 1)
const empty = await page.evaluate(() => {
  const cands = [[640, 426], [500, 300], [800, 600], [900, 200], [300, 700]]
  for (const [x, y] of cands) {
    const el = document.elementFromPoint(x, y)
    if (el && !el.closest('.cardbox-card') && el.closest('.cardbox-canvas')) return { x, y, tag: el.className }
  }
  return null
})
const c0 = await cam()
const s0 = await card('seed-0')
await page.keyboard.down('Space')
const classWhileHeld = await bodyHas('cardbox-space-pan')
await page.mouse.move(empty.x, empty.y); await page.mouse.down()
await page.mouse.move(empty.x + 40, empty.y + 30, { steps: 4 })
const panningClass = await bodyHas('cardbox-panning')
await page.mouse.up()
const c1 = await cam()
const s1 = await card('seed-0')
// 壓在卡片上也平移
await page.mouse.move(s1.cx, s1.cy); await page.mouse.down()
await page.mouse.move(s1.cx - 50, s1.cy + 20, { steps: 4 })
await page.mouse.up()
const c2 = await cam()
const s2 = await card('seed-0')
await page.keyboard.up('Space')
const classAfterRelease = await bodyHas('cardbox-space-pan')
const edAfterSpace = await editingId()
out.spacePan = {
  emptyAt: empty, classWhileHeld, panningClass, classAfterRelease,
  camDeltaEmpty: [c1.x - c0.x, c1.y - c0.y], camDeltaOverCard: [c2.x - c1.x, c2.y - c1.y],
  cardMoved: s1.left !== s0.left || s1.top !== s0.top || s2.left !== s1.left || s2.top !== s1.top,
  editingAfter: edAfterSpace,
  ok: classWhileHeld && panningClass && !classAfterRelease && near(c1.x - c0.x, 40) && near(c1.y - c0.y, 30) && near(c2.x - c1.x, -50) && near(c2.y - c1.y, 20) && s0.left === s2.left && s0.top === s2.top && edAfterSpace === null,
}
await esc(2)

// ---- D1 Esc 兩層:編輯中 Esc → 退出且留在選取;再 Esc → 清空 ----
await goto(162, 129, 1)
let s = await card('seed-0')
await page.mouse.click(s.cx, s.cy); await page.waitForTimeout(300)
const ed1 = await editingId()
await esc(1)
const ed2 = await editingId(); const sel2 = await selectedIds()
await esc(1)
const sel3 = await selectedIds()
out.escTwoLayers = { editingAfterClick: ed1, afterEsc: { editing: ed2, selected: sel2 }, afterSecondEsc: { selected: sel3 }, ok: ed1 === 'seed-0' && ed2 === null && sel2.length === 1 && sel2[0] === 'seed-0' && sel3.length === 0 }

// ---- D2 Enter 進編輯(恰好選一張) ----
s = await card('seed-0')
await page.mouse.click(s.cx, s.cy); await page.waitForTimeout(300)
await esc(1)
const active0 = await page.evaluate(() => document.activeElement?.tagName + '.' + document.activeElement?.className)
await page.keyboard.press('Enter'); await page.waitForTimeout(300)
const edEnter = await editingId()
out.enterEdits = { focusBefore: active0, editingAfterEnter: edEnter, ok: edEnter === 'seed-0' }
await esc(1)

// ---- D3 方向鍵微移:焦點在卡片根節點 → ↓ 1、Shift+↓ 22、↑ 1;← → 是進工具列(2026-10-31 的鍵盤路,刻意留的);
// 焦點在 body(框選後的狀態)→ → ← 也微移。600ms 後 Ctrl+Z 一次回到原位(合併成一筆) ----
const p0 = await card('seed-0')
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(50)
const pDown = await card('seed-0')
await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(50)
const pBig = await card('seed-0')
await page.keyboard.press('ArrowUp'); await page.waitForTimeout(50)
const pUp = await card('seed-0')
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(50)
const pRightOnCard = await card('seed-0')
const focusAfterRight = await page.evaluate(() => document.activeElement?.tagName + '.' + document.activeElement?.className)
await page.evaluate(() => document.activeElement?.blur())
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(50)
const pRight = await card('seed-0')
await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(50)
const pLeft = await card('seed-0')
await page.waitForTimeout(600)
await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
const pUndo = await card('seed-0')
const selAfterNudge = await selectedIds()
out.nudge = {
  start: [p0.left, p0.top], afterDown: [pDown.left, pDown.top], afterShiftDown: [pBig.left, pBig.top], afterUp: [pUp.left, pUp.top],
  rightOnCardRoot: { pos: [pRightOnCard.left, pRightOnCard.top], focus: focusAfterRight },
  afterRightOnBody: [pRight.left, pRight.top], afterLeftOnBody: [pLeft.left, pLeft.top], afterOneUndo: [pUndo.left, pUndo.top], selectedAfter: selAfterNudge,
  // 浮點:假資料的 jitter 座標加 1 不一定能 === 比對,用 1e-6 容差
  ok: near(pDown.top, p0.top + 1, 1e-6) && near(pBig.top, p0.top + 23, 1e-6) && near(pUp.top, p0.top + 22, 1e-6) && pRightOnCard.left === p0.left && near(pRight.left, p0.left + 1, 1e-6) && near(pLeft.left, p0.left, 1e-6) && near(pUndo.left, p0.left, 1e-6) && near(pUndo.top, p0.top, 1e-6),
}

// ---- D4 Ctrl+D 複製:+24/+24、選取換成新卡、新卡有 is-new、Ctrl+Z 整批消失 ----
const n0 = await cardCount()
const selBefore = await selectedIds()
await page.keyboard.press('Control+d')
const dup = await page.evaluate(() => {
  const src = document.querySelector('[data-card="seed-0"]')
  const nu = Array.from(document.querySelectorAll('.cardbox-card.is-lifted')).find((e) => e.dataset.card !== 'seed-0')
  return nu ? { id: nu.dataset.card, left: parseFloat(nu.style.left), top: parseFloat(nu.style.top), isNew: nu.classList.contains('is-new'), srcSelected: src.classList.contains('is-lifted'), srcLeft: parseFloat(src.style.left), srcTop: parseFloat(src.style.top) } : null
})
await page.waitForTimeout(400)
const n1 = await cardCount()
const isNewLater = dup && (await page.evaluate((id) => document.querySelector(`[data-card="${id}"]`)?.classList.contains('is-new'), dup.id))
await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
const n2 = await cardCount()
const dupGone = dup && (await page.evaluate((id) => !document.querySelector(`[data-card="${id}"]`), dup.id))
out.duplicate = {
  selectedBefore: selBefore, dup, countBefore: n0, countAfter: n1, countAfterUndo: n2, isNewAfter400ms: isNewLater, dupGoneAfterUndo: dupGone,
  ok: !!dup && near(dup.left, dup.srcLeft + 24, 1e-6) && near(dup.top, dup.srcTop + 24, 1e-6) && dup.isNew && !dup.srcSelected && n1 === n0 + 1 && isNewLater === false && n2 === n0 && dupGone === true,
}

// ---- D5 Ctrl+A 選視口內 ----
await esc(1)
await goto(300, 180, 0.5)
await page.keyboard.press('Control+a'); await page.waitForTimeout(100)
const ctrlA = await page.evaluate(() => {
  const r = { left: 0, top: 52, right: window.innerWidth, bottom: window.innerHeight }
  const all = Array.from(document.querySelectorAll('.cardbox-card'))
  const inView = all.filter((e) => { const b = e.getBoundingClientRect(); return b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom }).length
  const sel = all.filter((e) => e.classList.contains('is-lifted')).length
  return { dom: all.length, inView, selected: sel }
})
out.selectVisible = { ...ctrlA, ok: ctrlA.selected === ctrlA.inView && ctrlA.selected > 0 && ctrlA.selected < 40 }
await esc(1)

// ---- E3 拖卡中 is-dragging ----
await goto(162, 129, 1)
s = await card('seed-0')
await page.mouse.move(s.sx + 20, s.sy + 70); await page.mouse.down()
await page.mouse.move(s.sx + 40, s.sy + 85, { steps: 3 })
await page.mouse.move(s.sx + 60, s.sy + 100, { steps: 3 })
const draggingCls = (await card('seed-0')).cls.includes('is-dragging')
await page.mouse.up(); await page.waitForTimeout(150)
const afterDrag = await card('seed-0')
out.dragClass = { whileDragging: draggingCls, afterRelease: afterDrag.cls.includes('is-dragging'), moved: afterDrag.left !== s.left, ok: draggingCls && !afterDrag.cls.includes('is-dragging') && afterDrag.left !== s.left }
await page.keyboard.press('Control+z'); await esc(2)

// ---- E5 新卡入場(右鍵選單建卡)is-new → 動畫完消失 ----
await goto(162, 129, 1)
const n3 = await cardCount()
await page.mouse.click(empty.x, empty.y, { button: 'right' }); await page.waitForTimeout(250)
const menuItems = await page.evaluate(() => Array.from(document.querySelectorAll('.cardbox-canvas-menu button, .cardbox-context-menu button, [role="menuitem"]')).map((b) => b.textContent.trim()))
const newItem = menuItems.find((t) => /新增卡片|新卡片|新增/.test(t))
let newCard = null
if (newItem) {
  const idsBefore = await page.evaluate(() => Array.from(document.querySelectorAll('.cardbox-card')).map((e) => e.dataset.card))
  await page.evaluate((t) => { const b = Array.from(document.querySelectorAll('button, [role="menuitem"]')).find((b) => b.textContent.trim() === t); b?.click() }, newItem)
  await page.waitForTimeout(30)
  newCard = await page.evaluate((ids) => {
    const nu = Array.from(document.querySelectorAll('.cardbox-card')).find((e) => !ids.includes(e.dataset.card))
    return nu ? { id: nu.dataset.card, isNew: nu.classList.contains('is-new'), editing: nu.dataset.editing } : null
  }, idsBefore)
}
await page.waitForTimeout(400)
const newCardLater = newCard && (await page.evaluate((id) => document.querySelector(`[data-card="${id}"]`)?.classList.contains('is-new'), newCard.id))
out.newCardFlash = { menuItems, newItem, countBefore: n3, countAfter: await cardCount(), newCard, isNewAfter400ms: newCardLater, ok: !!newCard && newCard.isNew && newCardLater === false }
await esc(2)

// ---- 聚焦模式:進編輯 100ms 時其他卡仍 1,700ms 後 0.55;Esc 後 250ms 回 1 ----
await goto(162, 129, 1)
s = await card('seed-1')
const s0op = (await card('seed-0')).opacity
await page.mouse.click(s.cx, s.cy); await page.waitForTimeout(100)
const opEarly = (await card('seed-0')).opacity
await page.waitForTimeout(600)
const opLate = (await card('seed-0')).opacity
await page.keyboard.press('Escape'); await page.waitForTimeout(250)
const opBack = (await card('seed-0')).opacity
out.focusMode = { before: s0op, at100ms: opEarly, at700ms: opLate, after250msEsc: opBack, ok: s0op === '1' && opEarly === '1' && opLate === '0.55' && opBack === '1' }
await esc(1)

// ---- 補:第一批 f,右鍵貼著右緣 ----
// 右下角是小地圖(沒有右鍵選單),改按右緣中段:選單該從右邊推回來、origin 在右
const anyMenu = () => page.evaluate(() => { const m = document.querySelector('.cardbox-canvas-menu, .cardbox-context-menu'); return m ? { cls: m.className, origin: m.style.transformOrigin, left: m.style.left, top: m.style.top } : null })
await page.mouse.click(1270, 430, { button: 'right' }); await page.waitForTimeout(300)
out.menuBottomRight = await anyMenu()
await esc(1)

const allOk = Object.values(out).every((v) => !v || v.ok !== false)
console.log(JSON.stringify(out, null, 1))
console.log(allOk ? 'ALL OK' : 'FAILED: ' + Object.entries(out).filter(([, v]) => v && v.ok === false).map(([k]) => k).join(', '))
await browser.close()
