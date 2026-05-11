import { useState } from 'react'
import { clearAll } from '../persistence/db'
import { useCameraStore } from '../store/cameraStore'
import { generateFakeData } from './fakeData'
import { hydrateAll, seedIntoDb } from './App'

// 壓測按鈕:一鍵清空 + 生成 N 張有真實內文的假卡片,驗證 5K-10K 卡渲染效能
// 只在 dev 顯示(import.meta.env.DEV)
export function StressTestButton() {
  const [busy, setBusy] = useState(false)

  const onClick = async () => {
    if (busy) return
    const input = window.prompt('要生成幾張壓測卡片?(上限 10000)', '1000')
    if (!input) return
    const n = Math.min(10000, Math.max(1, Math.floor(Number(input))))
    if (!Number.isFinite(n) || n <= 0) {
      window.alert('請輸入正整數')
      return
    }
    if (!window.confirm(`會清空所有現有卡片並生成 ${n} 張壓測卡片,確定?`)) return

    setBusy(true)
    const t0 = performance.now()
    try {
      await clearAll()
      const data = generateFakeData(n)
      await seedIntoDb(data)
      hydrateAll(data)
      // 重置 camera 到原點,讓使用者看得到剛生成的卡海
      useCameraStore.getState().setCamera({ x: 0, y: 0, zoom: 0.5 })
      const dt = Math.round(performance.now() - t0)
      console.log(`[stress] 生成 ${n} 張卡片,耗時 ${dt}ms`)
      window.alert(`✅ 已生成 ${n} 張卡片\n總耗時 ${dt}ms\n\n請拿滑鼠平移/縮放測試流暢度`)
    } catch (err) {
      console.error('[stress]', err)
      window.alert(`壓測失敗:${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  // 浮動在右下角,不依賴任何 toolbar 容器(TopBar 目前沒被 mount)
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      title="清空 + 生成 N 張有真實內文的假卡片(僅 dev)"
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 16,
        transform: 'translateX(-50%)',
        zIndex: 1000,
        padding: '8px 14px',
        background: '#fff',
        border: '1px solid #d1d5db',
        borderRadius: 8,
        boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
        cursor: busy ? 'wait' : 'pointer',
        fontSize: 13,
        fontFamily: 'inherit',
      }}
    >
      {busy ? '生成中…' : '🧪 壓測'}
    </button>
  )
}
