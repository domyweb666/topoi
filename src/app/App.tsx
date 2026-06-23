import { useEffect, useState } from 'react'
import { AiAssistantPanel } from '../ai/AiAssistantPanel'
import { CardContextMenu } from '../card/CardContextMenu'
import { CardInfoPanel } from '../card/CardInfoPanel'
import { CanvasContextMenu } from '../canvas/CanvasContextMenu'
import { SectionContextMenu } from '../section/SectionContextMenu'
import { FullscreenCard } from '../card/FullscreenCard'
import { InfiniteCanvas } from '../canvas/InfiniteCanvas'
import { Minimap } from '../canvas/Minimap'
import { SnapshotPreloader } from '../canvas/SnapshotPreloader'
import { SearchBar } from '../search/SearchBar'
import { LeftSidebar } from './LeftSidebar'
import { LeftEdgeTab, RightEdgeTab } from './EdgeTabs'
import { MultiSelectToolbar } from './MultiSelectToolbar'
import { RightSidebar } from './RightSidebar'
import { ImportModal } from '../import/ImportModal'
import { DataMenu } from './DataMenu'
import { AppDialogs } from './AppDialogs'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { useSectionStore } from '../section/sectionStore'
import { clearAll, getStorageAdapter, loadAll } from '../persistence/db'
import { flushNow, startAutosave } from '../persistence/autosave'
import { loadEmbeddingCache } from '../search/semantic'
import { seedProgressFromDisk } from '../canvas/cardSnapshotCache'
import { useHistoryStore, pushHistory } from '../history/historyStore'
import { useEditingStore } from '../store/editingStore'

// 從 :hover 抓被滑鼠停留的卡 id(Ctrl+Shift+Enter 沒 editing 時備援)
function hoveredCardId(): string | null {
  if (typeof document === 'undefined') return null
  const el = document.querySelector<HTMLElement>('[data-card]:hover')
  return el?.getAttribute('data-card') ?? null
}
import { generateFakeData, generateWelcomeData } from './fakeData'

// seed 完直接寫進儲存,讓 startAutosave 的 baseline 一致
export async function seedIntoDb(data: ReturnType<typeof generateWelcomeData>) {
  const adapter = await getStorageAdapter()
  await adapter.saveCards(data.cards, [])
  await adapter.savePlacements(data.placements, [])
  if (data.links.length) await adapter.saveLinks(data.links, [])
}

export function hydrateAll(data: {
  cards: Parameters<ReturnType<typeof useCardStore.getState>['hydrate']>[0]
  placements: Parameters<ReturnType<typeof useCardStore.getState>['hydrate']>[1]
  links: Parameters<ReturnType<typeof useLinkStore.getState>['hydrate']>[0]
  sections?: Parameters<ReturnType<typeof useSectionStore.getState>['hydrate']>[0]
}) {
  useCardStore.getState().hydrate(data.cards, data.placements)
  useLinkStore.getState().hydrate(data.links)
  useSectionStore.getState().hydrate(data.sections ?? [])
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

    // 載入 embedding cache(快,不阻塞主流程)
    await loadEmbeddingCache()

    if (Number.isFinite(seedN) && seedN > 0) {
      // ?seed=N:清空後 seed N 張假卡(同步寫進 DB)
      await clearAll()
      const data = generateFakeData(seedN)
      await seedIntoDb(data)
      hydrateAll(data)
    } else {
      const loaded = await loadAll()
      if (loaded.cards.length === 0) {
        // 第一次開:seed 三張歡迎卡並同步寫入 DB
        const welcome = generateWelcomeData()
        await seedIntoDb(welcome)
        hydrateAll(welcome)
      } else {
        hydrateAll(loaded)
      }
    }

    // HUD 進度 seed:掃 disk 上已有 snapshot 的 cardId,filter 到當前卡 id,
    // 加到 done counter,讓 HUD 一開就反映「F5 不必重生」,而不是從 0 開始
    // 跑在 startAutosave 後面當背景作業,不阻塞 ready
    void (async () => {
      try {
        const adapter = await getStorageAdapter()
        const diskCardIds = await adapter.listSnapshotCardIds()
        const currentCardIds = new Set(useCardStore.getState().cards.keys())
        const valid = diskCardIds.filter((id) => currentCardIds.has(id))
        seedProgressFromDisk(valid)

        // 孤兒 GC:disk 上有 snapshot 但卡片已不存在(刪卡時漏清、或舊版殘留)→ 整個
        // cardId 資料夾刪掉,免得磁碟堆滿再也用不到的 PNG。複用同一次掃描的補集,零額外成本。
        // hydrateAll 已先跑完,currentCardIds 是完整集合,不會誤刪剛載入的卡。
        // 背景作業,刪失敗無所謂(下次開機再試),不阻塞 ready。
        const orphans = diskCardIds.filter((id) => !currentCardIds.has(id))
        for (const id of orphans) {
          try {
            await adapter.deleteSnapshotsByCard(id)
          } catch (err) {
            console.warn('[snapshot] gc orphan failed', id, err)
          }
        }
        if (orphans.length > 0) {
          console.info(`[snapshot] gc 清掉 ${orphans.length} 張孤兒卡的快照`)
        }
      } catch (err) {
        console.warn('[snapshot] seed progress from disk failed', err)
      }
    })()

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

    // Ctrl+\ 切換右側 sidebar(階段 6 chunk A3)
    // Ctrl+Z / Ctrl+Shift+Z 全域 undo/redo;在編輯器內(contenteditable / input / textarea)讓 Slate 自己處理
    // Ctrl+Shift+Enter 摺疊 / 展開「當前編輯卡」(對齊 Heptabase Fold 快捷鍵)
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        useUiStore.getState().toggleSidebar()
        return
      }
      // Ctrl+Shift+L:切換右側 AI 助理面板
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault()
        useUiStore.getState().toggleAiPanel()
        return
      }
      // Ctrl+Enter:全螢幕 / 退出全螢幕(對齊 Heptabase「Open in new tab」)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'Enter') {
        const fs = useUiStore.getState().fullscreenCardId
        if (fs) {
          e.preventDefault()
          useUiStore.getState().setFullscreenCardId(null)
          return
        }
        const editingId = useEditingStore.getState().editingCardId
        const targetId = editingId ?? hoveredCardId()
        if (!targetId) return
        e.preventDefault()
        useUiStore.getState().setFullscreenCardId(targetId)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
        const editingId = useEditingStore.getState().editingCardId
        const targetId = editingId ?? hoveredCardId()
        if (!targetId) return
        e.preventDefault()
        const p = useCardStore.getState().placements.get(targetId)
        if (!p) return
        const next = !(p.collapsed === true)
        useCardStore.getState().setCollapsed(targetId, next)
        // 摺疊時退出編輯避免內容被遮
        if (next && editingId === targetId) {
          useEditingStore.getState().setEditing(null)
        }
        pushHistory({ kind: 'setCollapsed', id: targetId, from: !next, to: next })
        return
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        const tgt = e.target as HTMLElement | null
        if (
          tgt?.isContentEditable ||
          tgt?.tagName === 'INPUT' ||
          tgt?.tagName === 'TEXTAREA'
        ) {
          return
        }
        e.preventDefault()
        if (e.shiftKey) useHistoryStore.getState().redo()
        else useHistoryStore.getState().undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        const tgt = e.target as HTMLElement | null
        if (
          tgt?.isContentEditable ||
          tgt?.tagName === 'INPUT' ||
          tgt?.tagName === 'TEXTAREA'
        ) {
          return
        }
        e.preventDefault()
        useHistoryStore.getState().redo()
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      mounted = false
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('keydown', onKey)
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
      <Minimap />
      <SearchBar />
      <LeftEdgeTab />
      <RightEdgeTab />
      <LeftSidebar />
      <ImportModal />
      <DataMenu />
      <MultiSelectToolbar />
      <CardContextMenu />
      <CardInfoPanel />
      <CanvasContextMenu />
      <SectionContextMenu />
      <FullscreenCard />
      <RightSidebar />
      <AiAssistantPanel />
      <AppDialogs />
{/* 背景預生 snapshot:跑在看不見的角落,跑完所有卡就自動停止 */}
      <SnapshotPreloader />
    </div>
  )
}
