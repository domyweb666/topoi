import { useEffect, useState } from 'react'
import { InfiniteCanvas } from '../canvas/InfiniteCanvas'
import { useCardStore } from '../store/cardStore'
import { clearAll, db, loadAll } from '../persistence/db'
import { flushNow, startAutosave } from '../persistence/autosave'
import { generateFakeData, generateWelcomeData } from './fakeData'

// seed 完直接寫進 DB,讓 startAutosave 的 baseline 一致
async function seedIntoDb(data: ReturnType<typeof generateWelcomeData>) {
  await db.transaction('rw', db.cards, db.placements, async () => {
    await db.cards.bulkPut(data.cards)
    await db.placements.bulkPut(data.placements)
  })
}

// Module 級 init promise — useEffect cleanup 不會中斷它,
// StrictMode 雙 mount 兩邊都 await 同一份結果
let initPromise: Promise<void> | null = null

function initApp(): Promise<void> {
  if (initPromise) return initPromise
  initPromise = (async () => {
    const params = new URLSearchParams(window.location.search)
    const seedParam = params.get('seed')
    const seedN = seedParam ? Number.parseInt(seedParam, 10) : NaN

    if (Number.isFinite(seedN) && seedN > 0) {
      // ?seed=N:清空後 seed N 張假卡(同步寫進 DB)
      await clearAll()
      const data = generateFakeData(seedN)
      await seedIntoDb(data)
      useCardStore.getState().hydrate(data.cards, data.placements)
    } else {
      const loaded = await loadAll()
      if (loaded.cards.length === 0) {
        // 第一次開:seed 三張歡迎卡並同步寫入 DB
        const welcome = generateWelcomeData()
        await seedIntoDb(welcome)
        useCardStore.getState().hydrate(welcome.cards, welcome.placements)
      } else {
        useCardStore.getState().hydrate(loaded.cards, loaded.placements)
      }
    }

    startAutosave()
  })()
  return initPromise
}

export default function App() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let mounted = true
    initApp().then(() => {
      if (mounted) setReady(true)
    })

    // 關頁前盡量 flush(瀏覽器 best-effort)
    const onBeforeUnload = () => {
      void flushNow()
    }
    window.addEventListener('beforeunload', onBeforeUnload)

    return () => {
      mounted = false
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [])

  if (!ready) {
    return (
      <div
        id="cardbox-canvas-root"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 14,
          color: '#888',
        }}
      >
        載入中…
      </div>
    )
  }

  return (
    <div id="cardbox-canvas-root">
      <InfiniteCanvas />
    </div>
  )
}
