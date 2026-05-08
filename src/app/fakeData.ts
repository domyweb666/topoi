import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'

const SAMPLE_TITLES = [
  '第一性原理',
  '複利效應',
  '慢思考 vs 快思考',
  '心流',
  '輸入決定輸出',
  '寫作即思考',
  '反脆弱',
  '安全邊際',
  '好奇心驅動',
  '邊界條件',
  '逆向工程',
  '減法設計',
]

// 開發用壓力測試:N 張假卡片均勻撒在格線 + jitter
// 用於驗收效能(階段 1 的 5000 張 60fps 關卡)
// 走 ?seed=N URL flag 觸發
export function generateFakeData(n: number): {
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
} {
  const cards: Card[] = []
  const placements: CardPlacement[] = []
  const cols = Math.ceil(Math.sqrt(n))
  const stride = 320
  const now = Date.now()
  for (let i = 0; i < n; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const jitterX = (Math.random() - 0.5) * 60
    const jitterY = (Math.random() - 0.5) * 60
    const title = SAMPLE_TITLES[i % SAMPLE_TITLES.length]
    const id = `seed-${i}`
    cards.push({
      id,
      md: `#${i} ${title}`,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    })
    placements.push({
      cardId: id,
      x: col * stride + jitterX,
      y: row * stride + jitterY,
      width: 240,
      height: 140,
    })
  }
  // ?seed=N 不附帶連結(壓力測試只測卡片渲染)
  return { cards, placements, links: [] }
}

// 第一次開 app(DB 空)的歡迎卡片
export function generateWelcomeData(): { cards: Card[]; placements: CardPlacement[]; links: Link[] } {
  const now = Date.now()
  const make = (md: string, x: number, y: number, w = 260, h = 160): [Card, CardPlacement] => {
    const id = crypto.randomUUID()
    return [
      { id, md, metadata: {}, createdAt: now, updatedAt: now },
      { cardId: id, x, y, width: w, height: h },
    ]
  }
  const cards: Card[] = []
  const placements: CardPlacement[] = []
  const samples: [string, number, number][] = [
    [
      '歡迎使用 Cardbox\n\n雙擊白板任何位置 = 新增卡片\n雙擊既有卡片 = 進入編輯\nEsc 或點空白 = 退出編輯',
      0,
      0,
    ],
    [
      '中鍵拖曳 = 平移畫布\n左鍵拖空白 = 平移\n左鍵拖卡片 = 移動卡片\n滾輪 = 縮放(以游標為錨)',
      320,
      0,
    ],
    [
      '所有變更會自動存到本機 IndexedDB,\n關掉視窗、重開瀏覽器內容都還在。',
      640,
      0,
    ],
  ]
  for (const [md, x, y] of samples) {
    const [c, p] = make(md, x, y)
    cards.push(c)
    placements.push(p)
  }
  // 歡迎卡之間串兩條示範連結:卡 1 → 卡 2 → 卡 3
  const links: Link[] = [
    {
      id: crypto.randomUUID(),
      fromId: cards[0].id,
      toId: cards[1].id,
      type: 'manual',
      createdAt: now,
    },
    {
      id: crypto.randomUUID(),
      fromId: cards[1].id,
      toId: cards[2].id,
      type: 'manual',
      createdAt: now,
    },
  ]
  return { cards, placements, links }
}
