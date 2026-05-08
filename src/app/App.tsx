import { useEffect } from 'react'
import { InfiniteCanvas } from '../canvas/InfiniteCanvas'
import { useCardStore } from '../store/cardStore'
import type { Card } from '../store/cardStore'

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

// 5000 張假卡,均勻撒在 5000×5000 世界,加 jitter 避免完美格線
function generateFakeCards(n: number): Card[] {
  const cards: Card[] = []
  const cols = Math.ceil(Math.sqrt(n))
  const stride = 320 // 卡片中心之間距離
  for (let i = 0; i < n; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const jitterX = (Math.random() - 0.5) * 60
    const jitterY = (Math.random() - 0.5) * 60
    const title = SAMPLE_TITLES[i % SAMPLE_TITLES.length]
    cards.push({
      id: `c${i}`,
      x: col * stride + jitterX,
      y: row * stride + jitterY,
      width: 240,
      height: 140,
      md: `#${i} ${title}`,
    })
  }
  return cards
}

export default function App() {
  const setAll = useCardStore((s) => s.setAll)

  useEffect(() => {
    setAll(generateFakeCards(5000))
  }, [setAll])

  return (
    <div id="cardbox-canvas-root">
      <InfiniteCanvas />
    </div>
  )
}
