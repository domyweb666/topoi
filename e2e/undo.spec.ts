import { test, expect } from '@playwright/test'

// prod build 不 serve /src/ 原始檔,store 走 App.tsx 的 ?e2e=1 測試鉤子拿
type Placement = { cardId: string; x: number; y: number; width: number; height: number }
type TestHook = {
  __cardboxTest: {
    cardStore: {
      getState: () => {
        placements: Map<string, Placement>
        movePlacement: (id: string, x: number, y: number) => void
      }
    }
    pushHistory: (a: unknown) => void
  }
}

// 驗 Ctrl+Z 把拖曳的卡片回到原位
test('Ctrl+Z 還原卡片拖曳', async ({ page }) => {
  await page.goto('/?e2e=1')
  await page.waitForSelector('[data-card]')

  // 透過 store API 執行一個可預測的「拖曳」(避免 Playwright pointer 模擬不穩),
  // 然後送 Ctrl+Z 走 App.tsx 的全域 keydown,看位置回到原點
  const result = await page.evaluate(() => {
    const hook = (window as unknown as TestHook).__cardboxTest
    const placements = hook.cardStore.getState().placements
    const firstId = placements.keys().next().value as string
    const before = placements.get(firstId)
    if (!before) return { error: 'no placement' }
    const fromX = before.x
    const fromY = before.y
    const toX = fromX + 200
    const toY = fromY + 150
    hook.cardStore.getState().movePlacement(firstId, toX, toY)
    hook.pushHistory({
      kind: 'movePlacements',
      cards: [{ id: firstId, fromX, fromY, toX, toY }],
    })
    return { firstId, fromX, fromY, toX, toY }
  })
  expect(result).toBeTruthy()
  if ('error' in (result as object)) throw new Error((result as { error: string }).error)
  const r = result as { firstId: string; fromX: number; fromY: number; toX: number; toY: number }

  // 卡片真的移走了
  const moved = await page.evaluate((id: string) => {
    const hook = (window as unknown as TestHook).__cardboxTest
    const p = hook.cardStore.getState().placements.get(id)
    return p ? { x: p.x, y: p.y } : null
  }, r.firstId)
  expect(moved).toEqual({ x: r.toX, y: r.toY })

  // Ctrl+Z 在 body 上(非 contenteditable),走全域 undo
  await page.locator('body').click() // 先聚焦在非編輯元素
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(100)

  const after = await page.evaluate((id: string) => {
    const hook = (window as unknown as TestHook).__cardboxTest
    const p = hook.cardStore.getState().placements.get(id)
    return p ? { x: p.x, y: p.y } : null
  }, r.firstId)
  expect(after).toEqual({ x: r.fromX, y: r.fromY })
})
