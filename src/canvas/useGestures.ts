import { useEffect, useState } from 'react'
import { isMac } from '../app/platform'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { cancelCameraAnimation, smoothZoomBy } from './cameraAnimation'

// 無修飾鍵的 wheel 是「平移」還是「縮放」(2026-11-01 A5)。
// 以前只有 mac 把它當平移;Windows 筆電的精準觸控板雙指一滑是縮放,跟 Windows 上每個 app 的
// 慣例相反。改成看事件本身:滑鼠滾輪一格在 Chromium 是 wheelDeltaY = ±120 的倍數(或非像素模式),
// 觸控板是任意小數、常帶 deltaX。平滑滾輪的滑鼠(自由滾動模式)會被當成觸控板,
// 設定頁的「滾輪動作」可以強制。mac 維持原樣:無修飾鍵一律平移(系統慣例,滑鼠滾輪也是)
function wheelIsPan(e: WheelEvent): boolean {
  const mode = useUiStore.getState().wheelMode
  if (mode === 'pan') return true
  if (mode === 'zoom') return false
  if (isMac) return true
  if (e.deltaMode !== 0) return false
  if (e.deltaX !== 0) return true
  // 合成事件(e2e / 探針)的 wheelDeltaY 不是 120 的倍數,用 |deltaY| ≥ 50 補一道:一格是 100,觸控板通常是個位數到二三十
  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0
  const fromMouse = (legacy !== 0 && legacy % 120 === 0) || Math.abs(e.deltaY) >= 50
  return !fromMouse
}
// editingStore 在 wheel 處理裡用 .getState() 拿即時值,不訂閱(避免 wheel 期間 re-render)

// 滾輪 = 縮放(以游標為錨);中鍵拖曳、空白鍵 + 左鍵拖曳 = 平移
// mac 例外:觸控板沒有中鍵,雙指捲動 = 平移、pinch / ⌘+滾輪 = 縮放
// (Figma / Heptabase 同慣例;Windows 行為與手感完全不動,2026-07-17)
// 卡片上的左鍵由 CardView 接(單擊進編輯、拖曳搬卡),這裡用 data-card 屬性過濾掉
// 回傳 isPanning 給 InfiniteCanvas 切游標(只在實際 pan 中才顯示 grabbing)
// 使用者一有自己的手勢,鏡頭動畫(cameraAnimation)就讓路
export function useGestures(target: HTMLElement | null) {
  const [isPanning, setIsPanning] = useState(false)

  useEffect(() => {
    if (!target) return

    // 滾輪 zoom 也走 rAF 合併:trackpad 一段手勢瞬間爆 60+ event,
    // 一張幾百張卡時每次都 zoomAt 會把整個 store 訂閱鏈拉爆。
    // 多次 event 之間累積 factor(乘法),anchor 用最新 event 座標。
    let pendingFactor = 1
    let pendingAnchorX = 0
    let pendingAnchorY = 0
    let zoomRafId: number | null = null
    const flushZoom = () => {
      zoomRafId = null
      if (pendingFactor === 1) return
      const f = pendingFactor
      const ax = pendingAnchorX
      const ay = pendingAnchorY
      pendingFactor = 1
      useCameraStore.getState().zoomAt(ax, ay, f)
    }

    // 累積本幀的位移,rAF 才真正套用到 cameraStore。
    // 之前每個 pointermove(120Hz)直接 panBy → cameraStore 訂閱鏈整片炸開
    // (InfiniteCanvas / CanvasLayer / Minimap / SectionRenderer 全部 re-render),
    // 1000+ 卡時可感頓挫。mac 的 wheel 平移也共用這條 rAF 通道。
    let pendingDx = 0
    let pendingDy = 0
    let rafId: number | null = null
    const flushPan = () => {
      rafId = null
      if (pendingDx === 0 && pendingDy === 0) return
      const dx = pendingDx
      const dy = pendingDy
      pendingDx = 0
      pendingDy = 0
      useCameraStore.getState().panBy(dx, dy)
    }

    // 這個方向還有沒有捲動空間;捲到底 / 頂就交棒出去(回到白板縮放 / 平移),不要卡住手感
    const hasScrollRoom = (el: HTMLElement, dy: number): boolean =>
      dy > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 1

    // 找滑鼠底下「還捲得動」的卡內捲動區(筆記格、原文格)。
    // 為什麼用座標命中而不是從 e.target 往上找:預覽狀態的卡片內容是 pointer-events:none
    // (滑鼠事件要穿透給畫布手勢),e.target 落在哪一格看不出來,rect 比對不吃 pointer-events,
    // 編輯中與預覽兩種狀態共用同一條路。
    // scope 是游標底下那張卡(2026-11-01):捲動區一定在它自己的卡裡,只掃那張卡的兩三個框,
    // 不必每個 wheel 事件對整個 document 的區塊逐一 getBoundingClientRect;
    // 找不到卡才退回全頁掃(保險,行為跟以前一樣)
    const scrollRegionAtPoint = (
      scope: ParentNode,
      x: number,
      y: number,
      dy: number,
    ): HTMLElement | null => {
      const regions = scope.querySelectorAll<HTMLElement>('[data-scroll-region]')
      // 由後往前找:DOM 後面的卡通常疊在上面
      for (let i = regions.length - 1; i >= 0; i--) {
        const el = regions[i]
        const r = el.getBoundingClientRect()
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
        return hasScrollRoom(el, dy) ? el : null
      }
      return null
    }

    const onWheel = (e: WheelEvent) => {
      // 滾輪語意:
      // - 卡內捲動區 / 編輯中卡片的外框,還捲得動 = 捲它(吃掉,不縮放畫布)
      // - 游標在 DOM 卡上(預覽卡、捲到底的框)= 什麼都不做,不縮放
      // - 其餘(白板、Canvas tier 的色塊)= 縮放(以游標為錨)
      e.preventDefault()
      // 拖卡中鎖住滾輪(2026-11-01 C6):flushDrag 用「當下 zoom」換算從起點算起的位移,
      // 拖到一半轉滾輪 zoom 一變,卡片會往旁邊漂。拖曳中 body 掛著 .cardbox-dragging
      // (useCardDrag / useCanvasTierPointer 都掛),看到就整個不理
      if (document.body.classList.contains('cardbox-dragging')) return
      // 單位正規化:Windows 滾輪可設成「按行 / 按頁」捲動,此時 deltaY 是
      // 行數 / 頁數(個位數),不換算成像素的話縮放形同失效(2026-07-17)。
      // 像素模式(deltaMode=0,開發機預設)unit=1,行為與手感完全不變。
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1
      const dx = e.deltaX * unit
      const dy = e.deltaY * unit
      const t = e.target as HTMLElement | null
      const cardDiv = t?.closest('[data-card]') as HTMLElement | null
      // 卡片內部的獨立捲動區:滑鼠停在原文區就捲它,不動卡片本體、也不縮放畫布 ——
      // 「下面滑原文、上面寫筆記」可以各滑各的(2026-08-26 多米需求)
      const region = scrollRegionAtPoint(cardDiv ?? document, e.clientX, e.clientY, dy)
      if (region) {
        region.scrollTop += dy
        return
      }
      if (cardDiv) {
        const editingId = useEditingStore.getState().editingCardId
        const cardId = cardDiv.getAttribute('data-card')
        if (cardId === editingId) {
          // 編輯中的卡:滾輪只捲它,捲不動就什麼都不做,絕不縮放白板。
          // 11-01 第一批曾改成「捲不動就放給白板」,多米實際用了說打字時滾輪一動整張卡就
          // 變大變小,很怪(同日回報)。要拉遠看旁邊的卡,滑鼠移到白板空白處再滾就好
          const editorEl = cardDiv.querySelector('[data-card-editor]') as HTMLElement | null
          if (editorEl && hasScrollRoom(editorEl, dy)) editorEl.scrollTop += dy
          return
        }
        // 非編輯卡(2026-11-01 多米:滑鼠在卡片內滾輪不要縮放視野):捲不動也只是停住,不縮放。
        // 觸控板雙指捲動(平移)照樣放行,不然卡片排得密的地方觸控板就移不動畫布;
        // Ctrl / ⌘ + 滾輪與 pinch 是明確要縮放,也放行
        if (!e.ctrlKey && !e.metaKey && !wheelIsPan(e)) return
      }
      // mac 觸控板:無修飾鍵的雙指捲動 = 平移(觸控板沒中鍵,沒這條就無法移動畫布)。
      // pinch 縮放瀏覽器會合成 ctrlKey=true 的 wheel 事件,會走下面縮放分支。
      // 2026-11-01 A5:不只 mac,Windows 觸控板的雙指捲動也走這裡(判斷在 wheelIsPan)
      if (!e.ctrlKey && !e.metaKey && wheelIsPan(e)) {
        cancelCameraAnimation()
        pendingDx += -dx
        pendingDy += -dy
        if (rafId === null) rafId = requestAnimationFrame(flushPan)
        return
      }
      // 縮放。錨點 = 游標在容器裡的位置
      const rect = target.getBoundingClientRect()
      const ax = e.clientX - rect.left
      const ay = e.clientY - rect.top
      // 0.0015 是手感調出來的,不要動(Windows 滾輪)。
      // mac pinch 的 delta 小一個量級,獨立常數,手感要 mac 實機再調。
      const pinch = isMac && e.ctrlKey
      const factor = Math.exp(-dy * (pinch ? 0.01 : 0.0015))
      // 一格一格的滾輪(像素模式一格 100、或按行 / 按頁模式)走平滑逼近:一格 150ms 內走完,
      // 不再一跳一跳(2026-11-01);觸控板 / pinch 的 delta 本來就連續,照舊 rAF 合併後直接套
      const notched = !pinch && (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50)
      if (notched) {
        smoothZoomBy(factor, ax, ay)
        return
      }
      cancelCameraAnimation()
      pendingAnchorX = ax
      pendingAnchorY = ay
      pendingFactor *= factor
      if (zoomRafId === null) zoomRafId = requestAnimationFrame(flushZoom)
    }

    let dragging = false
    let lastX = 0
    let lastY = 0

    const beginPan = (e: PointerEvent) => {
      cancelCameraAnimation()
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      target.setPointerCapture(e.pointerId)
      document.body.classList.add('cardbox-panning')
      setIsPanning(true)
    }

    // 空白鍵 + 左鍵拖曳 = 平移(2026-11-01)。Figma / Heptabase / Miro 都是這個手勢;沒有中鍵的人
    // (筆電滑鼠、觸控板)以前在 Windows 只能靠小地圖移。按著空白鍵時 pointerdown 在 capture 階段
    // 先接手並 stopImmediatePropagation:框選(useBoxSelect)、遠景拖卡(useCanvasTierPointer)、
    // 卡片拖曳(CardView 的 React handler 掛在 root,事件冒不上去)都收不到,壓在卡片上也一樣平移。
    // 游標靠 body 的 .cardbox-space-pan / .cardbox-panning 兩個 class 換成 grab / grabbing(App.css)
    let spaceHeld = false
    const setSpaceHeld = (v: boolean) => {
      if (spaceHeld === v) return
      spaceHeld = v
      document.body.classList.toggle('cardbox-space-pan', v)
    }
    // 打字、焦點在按鈕 / 下拉上時空白鍵有自己的意思,不接手也不擋
    const spaceBelongsToTarget = (t: EventTarget | null): boolean => {
      if (!(t instanceof HTMLElement)) return false
      return (
        t.isContentEditable ||
        t.tagName === 'INPUT' ||
        t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' ||
        t.tagName === 'BUTTON'
      )
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || spaceBelongsToTarget(e.target)) return
      setSpaceHeld(true)
      // body 焦點下空白鍵的預設是捲頁面(頁面本來就捲不動,擋掉只是保險)
      e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false)
    }
    const onWindowBlur = () => setSpaceHeld(false)
    const onPointerDownCapture = (e: PointerEvent) => {
      if (!spaceHeld || e.button !== 0 || e.pointerType === 'touch') return
      e.stopImmediatePropagation()
      e.preventDefault()
      beginPan(e)
    }

    // 觸控螢幕(2026-07-17):平移原本只綁中鍵、縮放只綁 wheel,而容器又是
    // touch-action:none(自寫手勢),純觸控筆電對白板完全無計可施。
    // 空白處單指 = 平移、雙指 = pinch 縮放;卡片上的 touch 被 CardView 的
    // stopPropagation 擋住不會進來,滑鼠 / 筆路徑靠 pointerType 守衛零改動。
    const touches = new Map<number, { x: number; y: number }>()
    let pinchDist: number | null = null

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        cancelCameraAnimation()
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        pinchDist = null // 指頭數變了,pinch 距離重新起算
        target.setPointerCapture(e.pointerId)
        setIsPanning(true)
        return
      }
      // Heptabase 風:中鍵 = 平移;左鍵不平移(空白左鍵 = 框選由 InfiniteCanvas 接;
      // 按著空白鍵的左鍵在上面的 capture 階段已經接走了)
      if (e.button !== 1) return
      // 阻止瀏覽器中鍵 auto-scroll 預設行為
      e.preventDefault()
      beginPan(e)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        const prev = touches.get(e.pointerId)
        if (!prev) return
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (touches.size === 1) {
          pendingDx += e.clientX - prev.x
          pendingDy += e.clientY - prev.y
          if (rafId === null) rafId = requestAnimationFrame(flushPan)
        } else if (touches.size === 2) {
          const [a, b] = Array.from(touches.values())
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          if (pinchDist !== null && pinchDist > 0 && dist > 0) {
            const rect = target.getBoundingClientRect()
            pendingAnchorX = (a.x + b.x) / 2 - rect.left
            pendingAnchorY = (a.y + b.y) / 2 - rect.top
            pendingFactor *= dist / pinchDist
            if (zoomRafId === null) zoomRafId = requestAnimationFrame(flushZoom)
          }
          pinchDist = dist
        }
        return
      }
      if (!dragging) return
      pendingDx += e.clientX - lastX
      pendingDy += e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      if (rafId === null) rafId = requestAnimationFrame(flushPan)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (touches.delete(e.pointerId)) {
          try {
            target.releasePointerCapture(e.pointerId)
          } catch {
            // pointercancel 後 capture 可能已被瀏覽器釋放
          }
        }
        pinchDist = null
        if (touches.size === 0) {
          if (rafId !== null) {
            cancelAnimationFrame(rafId)
            rafId = null
            flushPan()
          }
          setIsPanning(false)
        }
        return
      }
      if (!dragging) return
      dragging = false
      target.releasePointerCapture(e.pointerId)
      // 放開前 flush 累積的位移(避免最後一格被吃掉)
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
        flushPan()
      }
      document.body.classList.remove('cardbox-panning')
      setIsPanning(false)
    }

    target.addEventListener('wheel', onWheel, { passive: false })
    target.addEventListener('pointerdown', onPointerDownCapture, true)
    target.addEventListener('pointerdown', onPointerDown)
    target.addEventListener('pointermove', onPointerMove)
    target.addEventListener('pointerup', onPointerUp)
    target.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)

    return () => {
      target.removeEventListener('wheel', onWheel)
      target.removeEventListener('pointerdown', onPointerDownCapture, true)
      target.removeEventListener('pointerdown', onPointerDown)
      target.removeEventListener('pointermove', onPointerMove)
      target.removeEventListener('pointerup', onPointerUp)
      target.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
      setSpaceHeld(false)
      document.body.classList.remove('cardbox-panning')
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (zoomRafId !== null) cancelAnimationFrame(zoomRafId)
    }
  }, [target])

  return isPanning
}
