import { useSnapStore } from '../store/snapStore'

// 拖曳對齊紅色參考線。掛在 .cardbox-world 內,跟卡片同 transform context,
// 用世界座標直接 left/top/width/height 畫出 1px 紅線(視覺對齊 Heptabase)。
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
                borderLeft: '1px dashed #ef4444',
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
              borderTop: '1px dashed #ef4444',
              pointerEvents: 'none',
              zIndex: 3000,
            }}
          />
        )
      })}
    </>
  )
}
