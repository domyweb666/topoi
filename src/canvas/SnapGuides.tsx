import { useSnapStore } from '../store/snapStore'

// 拖曳對齊參考線。掛在 .cardbox-world 內,跟卡片同 transform context,
// 用世界座標直接 left/top/width/height 畫出 1px 實線。
// 2026-11-01 C7:紅虛線(Heptabase 的設計)換成藕荷實線,它以前是全 app 唯一一處紅色。
const GUIDE = '1px solid rgba(139, 90, 113, 0.85)'
export function SnapGuides() {
  const guides = useSnapStore((s) => s.guides)
  if (guides.length === 0) return null
  return (
    <>
      {guides.map((g, i) => {
        if (g.axis === 'vertical') {
          return (
            <div
              key={`v-${i}`}
              style={{
                position: 'absolute',
                left: g.x,
                top: g.minY,
                width: 0,
                height: g.maxY - g.minY,
                borderLeft: GUIDE,
                pointerEvents: 'none',
                zIndex: 3000,
              }}
            />
          )
        }
        return (
          <div
            key={`h-${i}`}
            style={{
              position: 'absolute',
              left: g.minX,
              top: g.y,
              width: g.maxX - g.minX,
              height: 0,
              borderTop: GUIDE,
              pointerEvents: 'none',
              zIndex: 3000,
            }}
          />
        )
      })}
    </>
  )
}
