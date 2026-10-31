// 預覽狀態的原文格捲不捲得動:灌一張原文 40 段的筆記卡,量 .cardbox-source-body 有沒有 overflow
//   TOPOI_PORT=5174 node scripts/feel-probes/measure-source-scroll.mjs
import { chromium } from 'playwright'
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
await p.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?e2e=1`); await p.waitForSelector('[data-card]')
const NL = '\n'
const body = Array.from({ length: 40 }, (_, i) => '原文第 ' + (i + 1) + ' 段落,內容夠長讓它需要捲動。').join(NL + NL)
await p.evaluate((md) => { const st = window.__cardboxTest.cardStore.getState(); const first = [...st.placements.values()][0]; const now = Date.now(); st.hydrate([{ id: 'src-card', md, metadata: {}, createdAt: now, updatedAt: now }], [{ cardId: 'src-card', x: first?.x ?? 0, y: first?.y ?? 0, width: 480, height: 340 }]) }, ['# 標題', '', '- 我的筆記', '', '<details open data-topoi="source">', '<summary>原文</summary>', '', body, '', '</details>'].join(NL))
await p.waitForTimeout(400)
console.log(await p.evaluate(() => { const c = document.querySelector('[data-card="src-card"]'); const q = (s) => c.querySelector(s); const g = (el) => el && { h: +el.getBoundingClientRect().height.toFixed(1), sh: el.scrollHeight, ch: el.clientHeight }; return { source: g(q('.cardbox-source')), srcBody: g(q('.cardbox-source-body')), overflow: q('.cardbox-source-body').scrollHeight - q('.cardbox-source-body').clientHeight } }))
await b.close()
