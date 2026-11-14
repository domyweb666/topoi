// 展示影片的示範資料。全部是假卡片,不碰使用者的真實資料。
const now = Date.now()
const DAY = 24 * 60 * 60 * 1000
const W = 340
const H = 360
// id 至少 6 個字元:短於這個長度,parser 不把 [[id]] 當引用
const mk = (id, md, x, y, updatedAt = now) => ({
  card: { id, md, metadata: {}, createdAt: updatedAt, updatedAt },
  placement: { cardId: id, x, y, width: W, height: H },
})

// 版面:五欄兩列。第三欄(x 900–1380)整欄留空給新卡片:app 的新卡是筆記版型,寬 480、高約 610,
// 左上角落在點兩下的位置往左 240、往上 80。第二欄下排留空給「拖文字變新卡」(寬也是 480,以放手點置中)。
export const VIEW = { x: 1140, y: 410, z: 0.6 }
export const NEW_CARD_AT = { x: 1140, y: 80 }
const CARDS = [
  mk('card-a1', `# 一張卡只寫一個想法\n\n卡片越小,越容易跟別的卡接起來。\n\n- 寫不下就拆成兩張\n- 拆出來的卡用連結接回去`, 0, 0),
  mk('card-a2', `# 用自己的話重寫\n\n抄書不算筆記。合上書,用自己的話寫一遍,寫不出來就是還沒懂。`, 0, 440),
  // 拖文字變新卡用:第二段是該獨立出去的內容
  mk('card-d1', `# 讀完一本書之後\n\n先把書闔上,寫三張卡。\n\n複習不用排表,翻到舊卡時順手改一句就算複習。`, 460, 0),
  mk('card-b1', `# 第一性原理\n\n把問題拆到不能再拆,只剩下最基本的事實,再從那裡往上推。\n\n> 從事實推理,不從類比推理。`, 1460, 0),
  // 刻意不寫「第一性原理」五個字:語意搜尋要靠意思找到它,寫了就變關鍵字比對
  mk('card-b2', `# 成本最底層是什麼\n\n造火箭先問原料多少錢,不問現有火箭賣多少。把價格拆回材料,再算一次。`, 1460, 440),
  mk('card-c1', `# 複利效應\n\n報酬多大是其次,重點是不要中斷。\n\n1. 找一件願意做十年的事\n2. 做到每天都能重複`, 1880, 0),
  mk('card-c2', `# 安全邊際\n\n估完內在價值,再打七折才買。七折是留給自己犯錯的空間。`, 1880, 440),
  // 時光機的目標:全白板只有這張超過 30 天沒動過,放遠一點讓鏡頭飛得看得出來
  mk('card-old', `# 寫作即思考\n\n寫不出來,通常是還沒想清楚。把模糊的直覺翻成句子,才看得到哪一步跳過了。`, 3400, 2100, now - 87 * DAY),
]
const LINKS = [
  ['card-a1', 'card-a2'],
  ['card-b1', 'card-b2'],
  ['card-c1', 'card-c2'],
].map(([f, t], i) => ({ id: `demo-l${i}`, fromId: f, toId: t, type: 'manual', createdAt: now }))

export const SCENE = {
  cards: CARDS.map((c) => c.card),
  placements: CARDS.map((c) => c.placement),
  links: LINKS,
  sections: [],
}

// ---------- 鳥瞰用:示範卡外圍再灌五千多張,每一群框成一個有名字的群組 ----------
// 六欄三列的格子,示範卡佔中間偏左那一格(col 2, row 1),其他十七格各一群
const TOPICS = ['思考模型', '投資', '寫作', '學習方法', '心理學', '產品設計', '行銷', '歷史', '健康', '溝通', '商業模式', '程式', '習慣', '決策', '經濟學', '閱讀筆記', '創業']
const TITLES = ['複利效應', '心流', '反脆弱', '逆向工程', '減法設計', '輸入決定輸出', '好奇心驅動', '邊界條件', '慢思考', '第二大腦', '選擇大於努力', '先求不敗', '認知負荷', '峰終定律', '飛輪效應', '機會成本', '倖存者偏差', '最小可行產品', '刻意練習', '二階思考']
const CARD_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6']
const SECTION_COLORS = ['#8b5a71', '#3aa6ff', '#f5a623', '#e25563', '#5b5b6b']
export const CELL = { w: 5600, h: 5200 }

function mulberry(seed) {
  let sd = seed
  return () => {
    sd = (sd + 0x6d2b79f5) | 0
    let t = Math.imul(sd ^ (sd >>> 15), 1 | sd)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildBird() {
  const rnd = mulberry(42)
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2
  const cards = []; const placements = []; const links = []; const sections = []
  let k = 0
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      if (col === 2 && row === 1) continue
      const cx = (col - 2) * CELL.w + VIEW.x + gauss() * 500
      const cy = (row - 1) * CELL.h + VIEW.y + gauss() * 500
      const n = 285 + Math.floor(rnd() * 60)
      const color = CARD_COLORS[k % CARD_COLORS.length]
      const start = cards.length
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
      for (let i = 0; i < n; i++) {
        const x = Math.round(cx + gauss() * 2700)
        const y = Math.round(cy + gauss() * 2500)
        const h = 170 + Math.floor(rnd() * 130)
        const id = `nb-${k}-${i}`
        cards.push({ id, md: `# ${TITLES[(k * 3 + i) % TITLES.length]}\n\n一段筆記。`, metadata: rnd() < 0.4 ? { color } : {}, createdAt: now, updatedAt: now })
        placements.push({ cardId: id, x, y, width: 280, height: h })
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 280); y1 = Math.max(y1, y + h)
        if (i > 0 && rnd() < 0.6) {
          const j = start + Math.floor(rnd() * i)
          links.push({ id: `nl-${k}-${i}`, fromId: cards[j].id, toId: id, type: 'manual', createdAt: now })
        }
      }
      sections.push({ id: `sec-${k}`, label: TOPICS[k], x: x0 - 90, y: y0 - 90, width: x1 - x0 + 180, height: y1 - y0 + 180, color: SECTION_COLORS[k % SECTION_COLORS.length], createdAt: now })
      k++
    }
  }
  return {
    cards: [...SCENE.cards, ...cards],
    placements: [...SCENE.placements, ...placements],
    links: [...SCENE.links, ...links],
    sections,
  }
}
export const BIRD = buildBird()

// 把 store 掛到 window,錄影腳本不用每次 import;跟 shoot-readme 一樣走 dev server 的同一份模組實例
export async function installHelpers(page) {
  await page.evaluate(async () => {
    const [{ useCardStore }, { useLinkStore }, { useSectionStore }, { useCameraStore }, { animateCameraTo }, { visibleCenterScreen }] = await Promise.all([
      import('/src/store/cardStore.ts'),
      import('/src/link/linkStore.ts'),
      import('/src/section/sectionStore.ts'),
      import('/src/store/cameraStore.ts'),
      import('/src/canvas/cameraAnimation.ts'),
      import('/src/app/canvasNav.ts'),
    ])
    window.__demo = {
      hydrate(data) {
        useCardStore.getState().hydrate(data.cards, data.placements)
        useLinkStore.getState().hydrate(data.links)
        useSectionStore.getState().hydrate(data.sections)
      },
      snapshot() {
        const c = useCardStore.getState()
        return {
          cards: [...c.cards.values()],
          placements: [...c.placements.values()],
          links: [...useLinkStore.getState().links.values()],
          sections: [...useSectionStore.getState().sections.values()],
        }
      },
      pan: (x, y, z) => useCameraStore.getState().panToWorld(x, y, z),
      // 鏡頭飛過去,跟 app 自己的跳轉同一套動畫
      fly: (cx, cy, z, duration = 'auto') => {
        const s = visibleCenterScreen()
        animateCameraTo({ zoom: z, x: s.x - cx * z, y: s.y - cy * z }, { duration, center: s })
      },
      zoom: () => useCameraStore.getState().zoom,
    }
  })
}
