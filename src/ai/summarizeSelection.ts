import { useCardStore } from '../store/cardStore'
import { askAi } from './askAi'
import { buildSummaryPrompt, spawnAiCard } from './summarize'
import { appToast } from '../app/dialogStore'
import { failMessage } from '../app/failMessage'

// 摘要選中的多張卡 → 生一張 AI 摘要卡放在選取範圍上方。
// 從 CardContextMenu 搬出來(2026-09-12 多選選單合併成一份),浮動工具列與右鍵共用。
//
// M22:進行中的防重入旗標放模組層 —— 選單一關就 unmount,component state 活不過
// askAi 往返,只有模組級旗標擋得住「以為沒反應再點一次」長出兩張重複摘要卡
let inFlight = false

export async function summarizeSelection(ids: string[]): Promise<void> {
  if (inFlight) {
    appToast('已有一個 AI 摘要正在進行中', 'info')
    return
  }
  inFlight = true
  try {
    const placements = useCardStore.getState().placements
    const cardsMap = useCardStore.getState().cards
    const sourceCards = ids
      .map((id) => cardsMap.get(id))
      .filter((c): c is NonNullable<typeof c> => !!c)
    if (sourceCards.length < 2) return

    // 算 selection bbox(只用 placement,新卡放在上方 80px)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    for (const id of ids) {
      const p = placements.get(id)
      if (!p) continue
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x + p.width > maxX) maxX = p.x + p.width
    }
    const NEW_W = 320
    const placeX = (minX + maxX) / 2 - NEW_W / 2
    const placeY = minY - 80 - 220

    const { prompt, truncated } = buildSummaryPrompt(sourceCards)
    // 執行中給回饋 — 以前 close() 後毫無動靜,使用者以為沒反應就再點一次
    appToast(
      truncated > 0
        ? `AI 摘要 ${sourceCards.length} 張卡中…(${truncated} 張內容過長已截斷)`
        : `AI 摘要 ${sourceCards.length} 張卡中…`,
      'info',
    )
    const reply = await askAi(prompt)
    spawnAiCard({
      md: reply,
      metadata: { aiSummaryOf: ids },
      sourceCardIds: ids,
      placement: { x: placeX, y: placeY, width: NEW_W, height: 220 },
    })
    appToast('已生成摘要卡', 'success')
  } catch (err) {
    console.error('[ai summary]', err)
    appToast(
      failMessage(
        'AI 摘要',
        err instanceof Error ? err.message : String(err),
        '確認設定 → AI 供應商連得上,再試一次。',
      ),
      'error',
    )
  } finally {
    inFlight = false
  }
}
