// 階段 1 純邏輯 smoke test。不碰 React,只驗 camera/viewport/spatialIndex 的數學
import assert from 'node:assert/strict'
import RBush from 'rbush'

// --- camera + viewport(從 cameraStore.ts / Viewport.ts 抽出純函式版本)---
function screenToWorld(sx, sy, cam) {
  return { x: (sx - cam.x) / cam.zoom, y: (sy - cam.y) / cam.zoom }
}
function worldToScreen(wx, wy, cam) {
  return { x: wx * cam.zoom + cam.x, y: wy * cam.zoom + cam.y }
}
function zoomAt(cam, screenX, screenY, factor) {
  const newZoom = Math.min(4, Math.max(0.05, cam.zoom * factor))
  const realFactor = newZoom / cam.zoom
  return {
    zoom: newZoom,
    x: screenX - (screenX - cam.x) * realFactor,
    y: screenY - (screenY - cam.y) * realFactor,
  }
}
function getVisibleBounds(cam, w, h, pad = 200) {
  const tl = screenToWorld(-pad, -pad, cam)
  const br = screenToWorld(w + pad, h + pad, cam)
  return { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y }
}

// 1. screen <-> world 互逆
{
  const cam = { x: 100, y: 50, zoom: 1.5 }
  const s = worldToScreen(200, 300, cam)
  const w = screenToWorld(s.x, s.y, cam)
  assert.ok(Math.abs(w.x - 200) < 1e-9 && Math.abs(w.y - 300) < 1e-9, '互逆')
}

// 2. zoomAt:游標下的世界點不動(這是錨點縮放的核心保證)
{
  const cam = { x: 50, y: 30, zoom: 1 }
  const cursorScreen = { x: 400, y: 300 }
  const worldUnderCursorBefore = screenToWorld(cursorScreen.x, cursorScreen.y, cam)
  const newCam = zoomAt(cam, cursorScreen.x, cursorScreen.y, 1.5)
  const worldUnderCursorAfter = screenToWorld(cursorScreen.x, cursorScreen.y, newCam)
  assert.ok(
    Math.abs(worldUnderCursorBefore.x - worldUnderCursorAfter.x) < 1e-9,
    `zoomAt anchor X: ${worldUnderCursorBefore.x} vs ${worldUnderCursorAfter.x}`,
  )
  assert.ok(
    Math.abs(worldUnderCursorBefore.y - worldUnderCursorAfter.y) < 1e-9,
    `zoomAt anchor Y: ${worldUnderCursorBefore.y} vs ${worldUnderCursorAfter.y}`,
  )
}

// 3. zoom clamp
{
  const cam = { x: 0, y: 0, zoom: 0.1 }
  const tooSmall = zoomAt(cam, 0, 0, 0.001)
  assert.equal(tooSmall.zoom, 0.05, 'zoom clamp min')
  const tooBig = zoomAt({ x: 0, y: 0, zoom: 3.5 }, 0, 0, 100)
  assert.equal(tooBig.zoom, 4, 'zoom clamp max')
}

// 4. getVisibleBounds:zoom=1 / x=y=0 下,1000x800 視口看到的世界邊界
{
  const b = getVisibleBounds({ x: 0, y: 0, zoom: 1 }, 1000, 800, 200)
  assert.equal(b.minX, -200)
  assert.equal(b.minY, -200)
  assert.equal(b.maxX, 1200)
  assert.equal(b.maxY, 1000)
}

// 5. spatialIndex:5000 張卡片 + 視口 query 速度與正確性
{
  class Tree extends RBush {}
  const tree = new Tree()
  const items = []
  // 跟 App.tsx 一樣:71 cols, stride 320, 240x140
  const N = 5000
  const cols = Math.ceil(Math.sqrt(N))
  for (let i = 0; i < N; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    items.push({
      id: `c${i}`,
      minX: col * 320,
      minY: row * 320,
      maxX: col * 320 + 240,
      maxY: row * 320 + 140,
    })
  }
  const t0 = performance.now()
  tree.load(items)
  const tLoad = performance.now() - t0

  // zoom=1, 視口 1920x1080,視窗放在世界 (1000, 1000) 附近
  // 需要把視口 bounds 平移到 1000,1000 → screen-world 反向:cam.x = -1000
  const cam = { x: -1000, y: -1000, zoom: 1 }
  const bounds = getVisibleBounds(cam, 1920, 1080, 200)
  const t1 = performance.now()
  let visible
  for (let i = 0; i < 100; i++) visible = tree.search(bounds)
  const tQuery = (performance.now() - t1) / 100

  console.log(`  載入 ${N} 張: ${tLoad.toFixed(2)}ms`)
  console.log(`  視口查詢平均: ${tQuery.toFixed(3)}ms (找到 ${visible.length} 張)`)
  assert.ok(visible.length > 20, 'visible 應 > 20')
  assert.ok(visible.length < 100, 'visible 應 < 100(視口虛擬化的意義)')
  assert.ok(tQuery < 1, '單次查詢應 < 1ms (5000 張規模)')
}

// 6. 驗證縮到很遠時 visible 仍可控(會大量增加但不會爆 5000)
{
  class Tree extends RBush {}
  const tree = new Tree()
  const items = []
  for (let i = 0; i < 5000; i++) {
    const col = i % 71
    const row = Math.floor(i / 71)
    items.push({
      id: `c${i}`,
      minX: col * 320,
      minY: row * 320,
      maxX: col * 320 + 240,
      maxY: row * 320 + 140,
    })
  }
  tree.load(items)
  // 加 LOD 後 MIN_ZOOM 拉到 0.05 — 現在所有可見卡片都允許,但 < 60px 走 Canvas
  const LOD_THRESHOLD = 60
  const camFar = { x: 0, y: 0, zoom: 0.05 }
  const bounds = getVisibleBounds(camFar, 1920, 1080, 200)
  const visible = tree.search(bounds)
  // 模擬 LOD 分流:< 60px 走 canvas tier
  let domCount = 0
  let canvasCount = 0
  for (const it of visible) {
    const screenW = (it.maxX - it.minX) * camFar.zoom
    if (screenW >= LOD_THRESHOLD) domCount++
    else canvasCount++
  }
  console.log(`  zoom 0.05 視口卡片: ${visible.length} 張 (DOM ${domCount} / Canvas ${canvasCount})`)
  // 在 zoom 0.05 + card 寬 240,螢幕寬 = 12px,全部走 canvas tier(預期)
  assert.equal(domCount, 0, '在最低 zoom 不該有 DOM tier 卡片')
  assert.ok(canvasCount > 1000, '最低 zoom 視口內應該大量 Canvas tier 卡片')
}

console.log('\n✅ 所有 smoke test 通過')
