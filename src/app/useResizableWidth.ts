import { useEffect, useRef } from 'react'

// 共用的「左 / 右側 panel 拖曳邊界改寬度」hook。
// 為什麼自己寫不引 react-resizable-panels:那個 lib 強迫整個 app 都包成 PanelGroup,
// 跟我們現有的 fixed-position sidebar 結構衝突。30 行 hook 解決。
//
// side: 'left' 拖右邊緣加寬,'right' 拖左邊緣加寬
// 寬度狀態由 caller 提供(用 uiStore),這個 hook 只負責拖曳手勢
type Side = 'left' | 'right'

export function useResizableWidth(opts: {
  initial: number
  min: number
  max: number
  side: Side
  onChange: (w: number) => void
}) {
  const { initial, min, max, side, onChange } = opts
  const draggingRef = useRef(false)
  const startXRef = useRef(0)
  const startWidthRef = useRef(initial)
  // initial 在拖曳開始時固定;之後 onChange 改值不影響 startWidth
  const initialRef = useRef(initial)
  initialRef.current = initial

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    draggingRef.current = true
    startXRef.current = e.clientX
    startWidthRef.current = initialRef.current
    document.body.style.cursor = 'ew-resize'
    document.body.style.userSelect = 'none'
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return
      const dx = e.clientX - startXRef.current
      const next = side === 'left' ? startWidthRef.current + dx : startWidthRef.current - dx
      onChange(Math.max(min, Math.min(max, next)))
    }
    const onUp = () => {
      if (!draggingRef.current) return
      draggingRef.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [side, min, max, onChange])

  return { onPointerDown }
}
