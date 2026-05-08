import { useEffect } from 'react'
import { InfiniteCanvas } from '../canvas/InfiniteCanvas'
import { useCardStore } from '../store/cardStore'
import type { Card, CardPlacement } from '../store/cardStore'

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

// 5000 張假卡,均勻撒在格線 + jitter。階段 2 chunk D 會改成從 Dexie 載
// 預設 5000 是為了驗收效能;階段 2 完成後會由 Dexie hydrate 取代
function generateFakeData(n: number): { cards: Card[]; placements: CardPlacement[] } {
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
    const id = `c${i}`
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
  return { cards, placements }
}

export default function App() {
  const hydrate = useCardStore((s) => s.hydrate)

  useEffect(() => {
    const { cards, placements } = generateFakeData(5000)
    hydrate(cards, placements)
  }, [hydrate])

  return (
    <div id="cardbox-canvas-root">
      <InfiniteCanvas />
    </div>
  )
}
