// 3b:筆記卡(三格)在 DOM(zoom 0.45)與 canvas 層(zoom 0.36)的樣子並排截圖,疊起來看位置差多少。
//   TOPOI_PORT=5174 node scripts/feel-probes/verify-note-tier.mjs
// 截圖落在 %TEMP%/topoi-feel-probes/note-dom.png / note-canvas.png
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const S = path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(S, { recursive: true })
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
await p.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=4`)
await p.waitForSelector('.cardbox-hud')
await p.evaluate(() => window.__cardboxTest.panToWorld(900, 900, 1)); await p.waitForTimeout(400)
// 兩張筆記卡:一張原文展開、一張收合
const makeNote = async (x, y, title, collapsed) => {
  await p.mouse.move(x, y); await p.waitForTimeout(50)
  await p.mouse.click(x, y, { button: 'right' }); await p.waitForTimeout(300)
  const items = await p.evaluate(() => Array.from(document.querySelectorAll('.cardbox-canvas-menu button, .cardbox-context-menu button')).map((b) => b.textContent.trim()))
  if (!items.includes('新卡片')) throw new Error('沒有「新卡片」:' + JSON.stringify(items) + ' at ' + await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [x, y]))
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === '新卡片'); b.click() })
  await p.waitForTimeout(300)
  await p.keyboard.type(title); await p.keyboard.press('ArrowDown'); await p.keyboard.type('第一條子彈筆記,寫自己的話,長一點讓它折行看看會不會對齊')
  await p.keyboard.press('Enter'); await p.keyboard.type('第二條')
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  // 原文內容直接改 md(鍵盤進不了原文格)
  const id = await p.evaluate(() => document.querySelector('.cardbox-card.is-lifted')?.dataset.card)
  await p.evaluate(([id, collapsed]) => {
    const el = document.querySelector(`[data-card="${id}"]`)
    const ev = new CustomEvent('cardbox-test-setmd')
    void ev
    // 透過 React 之外的途徑改 store:seed 模式沒掛 cardStore 鉤子,改用 DOM 事件也不行,
    // 退而求其次:用編輯器貼上
    return el ? 1 : 0
  }, [id, collapsed])
  return id
}
const idA = await makeNote(420, 300, '展開的筆記卡', false)
const idB = await makeNote(900, 300, '收合的筆記卡', true)
// 用編輯器把原文填進去:點進卡 → 把游標移到原文格(Ctrl+End)→ 打字
const fillSource = async (id, text, collapse) => {
  const r = await p.evaluate((id) => { const el = document.querySelector(`[data-card="${id}"]`); const b = el.querySelector('.cardbox-split-notes').getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 } }, id)
  await p.mouse.click(r.x, r.y); await p.waitForTimeout(250)
  await p.keyboard.press('Control+End'); await p.keyboard.type(text)
  await p.keyboard.press('Enter'); await p.keyboard.type('原文第二段,再長一點,這段要折到第二行去,看看折行的字對不對得上。')
  if (collapse) {
    // 收合:點「▼ 原文」那條
    const h = await p.evaluate((id) => { const el = document.querySelector(`[data-card="${id}"] .cardbox-source-head`); const b = el.getBoundingClientRect(); return { x: b.left + 30, y: b.top + b.height / 2 } }, id)
    await p.mouse.click(h.x, h.y); await p.waitForTimeout(200)
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
}
await fillSource(idA, '這是貼進來的原文第一段。', false)
await fillSource(idB, '收合卡的原文。', true)
await p.keyboard.press('Escape'); await p.waitForTimeout(200)

const out = {}
const shot = async (z, name) => {
  await p.evaluate(([z]) => window.__cardboxTest.panToWorld(900, 900, z), [z]); await p.waitForTimeout(1200)
  out[name] = await p.evaluate(() => document.querySelector('.cardbox-hud').textContent)
  await p.screenshot({ path: path.join(S, name + '.png'), clip: { x: 300, y: 150, width: 700, height: 420 } })
}
await shot(0.45, 'note-dom')
await shot(0.36, 'note-canvas')
await shot(0.45, 'note-dom-back')
const mdA = await p.evaluate((id) => document.querySelector(`[data-card="${id}"]`)?.dataset.noteStatus, idA)
console.log(JSON.stringify({ ...out, idA, idB, statusA: mdA, dir: S }, null, 1))
await b.close()
