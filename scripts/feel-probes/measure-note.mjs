// 量一張筆記卡(三格)在 DOM 的幾何:給 cardCanvasRenderer 畫遠景三格用(3b)。
//   TOPOI_PORT=5174 node scripts/feel-probes/measure-note.mjs
import { chromium } from 'playwright'
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
await p.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=4`); await p.waitForSelector('.cardbox-hud')
await p.evaluate(() => window.__cardboxTest.panToWorld(900, 900, 1)); await p.waitForTimeout(400)
await p.mouse.click(640, 426, { button: 'right' }); await p.waitForTimeout(250)
await p.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === '新卡片'); b.click() })
await p.waitForTimeout(300)
await p.keyboard.type('標題在這裡'); await p.keyboard.press('ArrowDown'); await p.keyboard.type('第一條子彈筆記,寫自己的話')
await p.keyboard.press('Enter'); await p.keyboard.type('第二條')
await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown')
await p.keyboard.type('這是貼進來的原文第一段,字級跟筆記不一樣。')
await p.keyboard.press('Enter'); await p.keyboard.type('原文第二段。')
await p.waitForTimeout(200)
// 原文:直接改 md 比較穩,用 Esc 退出後讀 DOM
await p.keyboard.press('Escape'); await p.waitForTimeout(400)
const out = await p.evaluate(() => {
  const card = document.querySelector('[data-note-status]')
  if (!card) return { err: 'no note card' }
  const cr = card.getBoundingClientRect()
  const rel = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { top: +(r.top - cr.top).toFixed(1), left: +(r.left - cr.left).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bg: cs.backgroundColor, borderTop: cs.borderTopWidth + ' ' + cs.borderTopColor, borderBottom: cs.borderBottomWidth + ' ' + cs.borderBottomColor, pad: cs.padding, font: cs.fontSize + '/' + cs.lineHeight + ' ' + cs.fontWeight, color: cs.color, radius: cs.borderRadius } }
  const q = (s) => card.querySelector(s)
  return {
    card: { w: cr.width, h: cr.height, status: card.dataset.noteStatus, md: undefined },
    toolbar: rel(q('.cardbox-card-toolbar')),
    body: rel(q('.cardbox-card-body')),
    title: rel(q('.cardbox-split-title')),
    titleH1: rel(q('.cardbox-split-title h1')),
    notes: rel(q('.cardbox-split-notes')),
    notesFirstLi: rel(q('.cardbox-split-notes .cardbox-edit-li')), notesSecondLi: rel(q('.cardbox-split-notes .cardbox-edit-li:nth-child(2)')), sourceP2: rel(q('.cardbox-source-body p:nth-child(2)')), md: (() => { const c = card.dataset.card; return c })(),
    source: rel(q('.cardbox-source')),
    sourceHead: rel(q('.cardbox-source-head')),
    sourceBody: rel(q('.cardbox-source-body')),
    sourceP: rel(q('.cardbox-source-body p')),
    vars: { band: getComputedStyle(card).getPropertyValue('--cb-note-band'), srcH: getComputedStyle(card).getPropertyValue('--cb-source-h') },
    html: card.querySelector('.cardbox-card-body')?.outerHTML.slice(0, 1200),
  }
})
console.log(JSON.stringify(out, null, 1))
await p.screenshot({ path: process.env.TEMP + '/topoi-feel-probes/note-card.png', clip: { x: 380, y: 100, width: 520, height: 650 } })
await b.close()
