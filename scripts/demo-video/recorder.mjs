// 錄影底層:CDP screencast 存幀、配音對時、假游標、全畫面字卡。
// 為什麼不用 Playwright recordVideo:它的碼率低,UI 文字會糊,也沒有滑鼠游標。
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export class Recorder {
  constructor(outDir, manifest) {
    this.outDir = outDir
    this.framesDir = join(outDir, 'frames')
    rmSync(this.framesDir, { recursive: true, force: true })
    mkdirSync(this.framesDir, { recursive: true })
    this.manifest = new Map(manifest.map((b) => [b.id, b]))
    this.base = 0
    this.frames = []
    this.timeline = []
    this.pending = []
  }

  // 影片時間:每段錄製接在上一段後面,段與段之間的準備時間不算
  now() {
    return this.base + Date.now() / 1000 - this.wall0
  }

  async start(ctx, page) {
    this.page = page
    this.cdp = await ctx.newCDPSession(page)
    this.wall0 = Date.now() / 1000
    this.cdp.on('Page.screencastFrame', (f) => {
      const t = this.base + f.metadata.timestamp - this.wall0
      const file = `${String(this.frames.length).padStart(6, '0')}.jpg`
      this.frames.push({ t: Math.max(t, this.base), file })
      this.pending.push(writeFile(join(this.framesDir, file), Buffer.from(f.data, 'base64')))
      this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 })
  }

  async stop() {
    await this.cdp.send('Page.stopScreencast')
    this.base = this.now()
    await this.cdp.detach().catch(() => {})
  }

  // 一段配音:標記開始時間 → 跑畫面動作 → 補滿到配音結束。動作超時就順延下一段,聲音不會蓋掉彼此
  async beat(id, fn, { tail = 0.35 } = {}) {
    const b = this.manifest.get(id)
    if (!b) throw new Error(`no beat ${id}`)
    const start = this.now()
    this.timeline.push({ id, start })
    // 動作時間點用配音長度的比例:換聲音或語速後還是對得上那句話
    const at = async (frac) => {
      const wait = start + frac * b.duration - this.now()
      if (wait > 0) await sleep(wait * 1000)
    }
    if (fn) await fn(at)
    const wait = start + b.duration + tail - this.now()
    const over = wait < 0 ? ` (動作超出 ${(-wait).toFixed(1)}s)` : ''
    console.log(`${id.padEnd(8)} ${start.toFixed(1)}s +${b.duration.toFixed(1)}s${over}`)
    if (wait > 0) await sleep(wait * 1000)
  }

  async finish() {
    await Promise.all(this.pending)
    // ffmpeg concat 清單:每幀顯示到下一幀為止;第一幀從 0 起算
    const lines = []
    const total = this.base
    this.frames.forEach((f, i) => {
      const next = i + 1 < this.frames.length ? this.frames[i + 1].t : total
      const dur = Math.max(next - (i === 0 ? 0 : f.t), 0.001)
      lines.push(`file 'frames/${f.file}'`, `duration ${dur.toFixed(4)}`)
    })
    lines.push(`file 'frames/${this.frames.at(-1).file}'`)
    writeFileSync(join(this.outDir, 'frames.txt'), lines.join('\n'))
    writeFileSync(join(this.outDir, 'timeline.json'), JSON.stringify({ total, beats: this.timeline }, null, 1))
    console.log(`總長 ${total.toFixed(1)}s,${this.frames.length} 幀`)
  }
}

// 假游標 + 字卡。pointer-events:none,不影響 app 的命中判斷
export async function installStage(page) {
  await page.addStyleTag({
    content: `
      .cardbox-hud, .cardbox-hud-progress { display: none !important; }
      #demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483600; pointer-events: none; width: 26px; height: 26px; margin: -2px 0 0 -2px; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); will-change: transform; }
      #demo-ring { position: fixed; z-index: 2147483500; pointer-events: none; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: rgba(139,90,113,.32); opacity: 0; transform: scale(.4); transition: opacity .28s, transform .28s; }
      #demo-ring.on { opacity: 1; transform: scale(1); }
      #demo-stage { position: fixed; inset: 0; z-index: 2147483000; background: #f7f6f4; opacity: 0; pointer-events: none; transition: opacity .55s ease; font-family: var(--ap-font, 'Noto Sans TC', sans-serif); color: #1d1d1f; overflow: hidden; }
      #demo-stage.on { opacity: 1; }
      #demo-key { position: fixed; left: 50%; bottom: 150px; transform: translateX(-50%); z-index: 2147483400; pointer-events: none; display: flex; gap: 8px; align-items: center; font: 600 22px var(--ap-font, 'Noto Sans TC', sans-serif); color: #1d1d1f; opacity: 0; transition: opacity .25s; }
      #demo-key.on { opacity: 1; }
      #demo-key kbd { font: inherit; padding: 8px 15px; background: #fff; border-radius: 9px; box-shadow: 0 2px 0 rgba(0,0,0,.18), 0 6px 18px rgba(0,0,0,.14); }
      #demo-stage .chapter { position: absolute; inset: 0; z-index: 5; background: #f7f6f4; color: #1d1d1f; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; font-size: 60px; font-weight: 700; letter-spacing: .08em; transition: opacity .55s ease; }
      #demo-stage .chapter::before { content: ''; width: 56px; height: 5px; border-radius: 3px; background: #8b5a71; }
      #demo-stage .chapter small { font-size: 23px; font-weight: 500; letter-spacing: .04em; color: #6e6068; }
      #demo-stage .chapter.out { opacity: 0; }
      #demo-title { position: fixed; left: 0; top: 0; bottom: 0; width: 760px; z-index: 2147482900; pointer-events: none; padding: 250px 0 0 96px; background: linear-gradient(90deg, rgba(247,246,244,.96) 0%, rgba(247,246,244,.9) 55%, rgba(247,246,244,0) 100%); font-family: var(--ap-font, 'Noto Sans TC', sans-serif); opacity: 0; transition: opacity .7s ease; }
      #demo-title.on { opacity: 1; }
      #demo-title h1 { font-size: 104px; font-weight: 700; margin: 0 0 14px; letter-spacing: .04em; color: #8b5a71; }
      #demo-title p { font-size: 27px; margin: 0; color: #4a4348; letter-spacing: .04em; }
      #demo-stage .hero { position: absolute; inset: 0; background: url('/docs/brand/marketing/hero-16x9-1536x864.jpg') center/cover; }
      #demo-stage .hero-text { position: absolute; left: 84px; top: 268px; }
      #demo-stage .hero-text h1 { font-size: 92px; font-weight: 700; margin: 0 0 18px; letter-spacing: .04em; color: #8b5a71; }
      #demo-stage .hero-text p { font-size: 25px; margin: 0; line-height: 1.7; color: #4a4348; }
      #demo-stage .file { position: absolute; inset: 0; display: grid; grid-template-columns: 430px 1fr; gap: 44px; padding: 118px 90px; }
      #demo-stage pre { margin: 0; font: 19px/1.75 Consolas, 'Noto Sans TC', monospace; white-space: pre-wrap; }
      #demo-stage .panel { background: #fff; border-radius: 16px; padding: 30px 34px; box-shadow: 0 8px 30px rgba(0,0,0,.07); }
      #demo-stage .panel h3 { margin: 0 0 18px; font-size: 18px; color: #8b5a71; font-weight: 700; word-break: break-all; }
    `,
  })
  await page.evaluate(() => {
    const cur = document.createElement('div')
    cur.id = 'demo-cursor'
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15.5 11.2-7.1 1.1-3.6 6.5z" fill="#1d1d1f" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    const ring = document.createElement('div')
    ring.id = 'demo-ring'
    const stage = document.createElement('div')
    stage.id = 'demo-stage'
    const keyHint = document.createElement('div')
    keyHint.id = 'demo-key'
    // 片名疊在實際畫面上:開場就看到產品,不用先看一張封面
    const title = document.createElement('div')
    title.id = 'demo-title'
    title.innerHTML = '<h1>藕記</h1><p>卡片盒筆記軟體</p>'
    document.body.append(ring, cur, stage, keyHint, title)
    const place = (e) => {
      cur.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
      ring.style.left = `${e.clientX}px`
      ring.style.top = `${e.clientY}px`
    }
    addEventListener('pointermove', place, true)
    addEventListener('pointerdown', (e) => { place(e); ring.classList.add('on') }, true)
    addEventListener('pointerup', () => ring.classList.remove('on'), true)
    window.__stage = {
      show(html, instant) {
        if (instant) stage.style.transition = 'none'
        stage.innerHTML = html
        stage.classList.add('on')
        cur.style.opacity = '0'
        if (instant) requestAnimationFrame(() => { stage.style.transition = '' })
      },
      hide() { stage.classList.remove('on'); cur.style.opacity = '1' },
      // 配音只說「快捷鍵」,按了哪幾個鍵顯示在畫面上(合成聲念不清楚 Ctrl G)
      keys(list, ms = 2600) {
        keyHint.innerHTML = list.map((k) => `<kbd>${k}</kbd>`).join('+')
        keyHint.classList.add('on')
        setTimeout(() => keyHint.classList.remove('on'), ms)
      },
      uncover() { stage.querySelector('.chapter')?.classList.add('out') },
      title(on) { title.classList.toggle('on', on) },
    }
  })
}

// 平滑移動滑鼠:Playwright 的 mouse.move 瞬間到位,錄起來游標會瞬移
let last = { x: 720, y: 500 }
export async function move(page, x, y, ms = 520) {
  const from = last
  const t0 = Date.now()
  for (;;) {
    const k = Math.min(1, (Date.now() - t0) / ms)
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e)
    if (k >= 1) break
    await sleep(8)
  }
  last = { x, y }
}

export async function clickAt(page, x, y, ms) {
  await move(page, x, y, ms)
  await sleep(130)
  await page.mouse.down()
  await sleep(70)
  await page.mouse.up()
}

export async function dragTo(page, x, y, ms = 900, button = 'left') {
  await page.mouse.down({ button })
  await sleep(90)
  await move(page, x, y, ms)
  await sleep(120)
  await page.mouse.up({ button })
}

export async function center(locator) {
  const b = await locator.boundingBox()
  if (!b) throw new Error('no box')
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b }
}

// 打字帶一點不規則間隔,看起來比較像人
export async function typeText(page, text, base = 75) {
  for (const ch of text) {
    await page.keyboard.type(ch)
    await sleep(base + Math.random() * 45)
  }
}
