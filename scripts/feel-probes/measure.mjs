import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=40`)
await page.waitForSelector('.cardbox-hud')
await page.evaluate(() => window.__cardboxTest.panToWorld(162, 129, 1))
await page.waitForTimeout(900)
const plain = await page.evaluate(() => {
  const card = document.querySelector('[data-card="seed-0"]')
  if (!card) return 'seed-0 not mounted: ' + document.querySelector('.cardbox-hud')?.textContent
  const cs = (el, pseudo) => el ? getComputedStyle(el, pseudo) : null
  const pick = (s, keys) => { const o = {}; for (const k of keys) o[k] = s[k]; return o }
  const body = card.querySelector('.cardbox-card-body')
  const tb = card.querySelector('.cardbox-card-toolbar')
  const h1 = body.querySelector('h1'), p = body.querySelector('p'), li = body.querySelector('.cardbox-edit-li'), bq = body.querySelector('blockquote'), strong = body.querySelector('strong')
  const keys = ['fontFamily','fontSize','lineHeight','fontWeight','color','marginTop','marginBottom','paddingLeft','paddingTop','paddingBottom','letterSpacing']
  const rel = (el) => el ? { top: el.getBoundingClientRect().top - card.getBoundingClientRect().top, left: el.getBoundingClientRect().left - card.getBoundingClientRect().left, h: el.getBoundingClientRect().height } : null
  return {
    toolbarH: tb?.offsetHeight, toolbarBorderBottom: cs(tb).borderBottomWidth, toolbarBoxSizing: cs(tb).boxSizing,
    bodyPadding: cs(body).padding, bodyFont: pick(cs(body), ['fontFamily','fontSize','lineHeight','color']), bodyRel: rel(body),
    h1: h1 ? pick(cs(h1), keys) : null, h1Rel: rel(h1),
    p: p ? pick(cs(p), keys) : null, pRel: rel(p),
    li: li ? pick(cs(li), keys) : null, liRel: rel(li),
    liBefore: li ? pick(cs(li, '::before'), ['left','top','width','height','backgroundColor','borderWidth','borderColor','borderRadius','position']) : null,
    bq: bq ? pick(cs(bq), [...keys, 'borderLeftWidth','borderLeftColor','marginLeft']) : null, bqRel: rel(bq),
    bqP: bq?.querySelector('p') ? pick(cs(bq.querySelector('p')), ['color','fontSize','lineHeight','margin']) : null,
    strongWeight: strong ? cs(strong).fontWeight : null,
    blocks: Array.from(body.querySelectorAll(':scope > *, :scope > div > *')).slice(0, 12).map(el => ({ tag: el.tagName, cls: el.className, top: Math.round((el.getBoundingClientRect().top - card.getBoundingClientRect().top) * 10) / 10, h: Math.round(el.getBoundingClientRect().height * 10) / 10 })),
  }
})
await page.evaluate(() => document.querySelector('.cardbox-toolbar-btn.is-primary').click())
await page.waitForTimeout(900)
const note = await page.evaluate(() => {
  const card = document.querySelector('[data-card][data-editing="true"]')
  if (!card) return 'no editing card'
  const tb = card.querySelector('.cardbox-card-toolbar')
  const cs = getComputedStyle(tb)
  const ed = card.querySelector('[contenteditable="true"]')
  const first = ed?.firstElementChild
  const h1 = first?.querySelector('h1')
  const src = card.querySelector('.cardbox-source')
  const srcHead = card.querySelector('.cardbox-source-head')
  const srcBody = card.querySelector('.cardbox-source-body')
  const rel = (el) => el ? { top: el.getBoundingClientRect().top - card.getBoundingClientRect().top, left: el.getBoundingClientRect().left - card.getBoundingClientRect().left, h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width } : null
  return {
    noteStatus: card.dataset.noteStatus, toolbarH: tb.offsetHeight, toolbarPadding: cs.padding, toolbarBorderBottom: cs.borderBottomWidth, toolbarBg: cs.backgroundColor,
    titleWrap: rel(first), titleWrapPadding: first ? getComputedStyle(first).padding : null, titleWrapBg: first ? getComputedStyle(first).backgroundColor : null,
    h1Font: h1 ? getComputedStyle(h1).fontSize + ' / ' + getComputedStyle(h1).lineHeight : null, h1Rel: rel(h1),
    editableRel: rel(ed), editablePadding: ed ? getComputedStyle(ed).padding : null,
    src: rel(src), srcBg: src ? getComputedStyle(src).backgroundColor : null, srcBorderTop: src ? getComputedStyle(src).borderTopWidth + ' ' + getComputedStyle(src).borderTopColor : null,
    srcHead: rel(srcHead), srcHeadFont: srcHead ? getComputedStyle(srcHead).fontSize + ' ' + getComputedStyle(srcHead).color + ' ' + getComputedStyle(srcHead).fontWeight : null, srcHeadBg: srcHead ? getComputedStyle(srcHead).backgroundColor : null,
    srcBody: rel(srcBody), srcBodyPadding: srcBody ? getComputedStyle(srcBody).padding : null,
    cardH: card.offsetHeight, cardW: card.offsetWidth,
  }
})
console.log(JSON.stringify({ plain, note }, null, 1))
await browser.close()
