import { useEffect, useState } from 'react'
import { AiAssistantPanel } from '../ai/AiAssistantPanel'
import { CardContextMenu } from '../card/CardContextMenu'
import { CardInfoPanel } from '../card/CardInfoPanel'
import { CardTagPicker } from '../card/CardTagPicker'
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
import { SettingsModal } from './SettingsModal'
import { AppDialogs } from './AppDialogs'
import { VersionBadge } from './VersionBadge'
import { BrandLockup } from './BrandLogo'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { useSectionStore } from '../section/sectionStore'
import { clearAll, getStorageAdapter, loadAll } from '../persistence/db'
import { consumeInlineTags } from '../tag/tagOps'
import { flushNow, startAutosave } from '../persistence/autosave'
import { loadEmbeddingCache } from '../search/semantic'
import { seedProgressFromDisk } from '../canvas/cardSnapshotCache'
import { useHistoryStore, pushHistory } from '../history/historyStore'
import { useEditingStore } from '../store/editingStore'
import { useCameraStore } from '../store/cameraStore'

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

// 載入遷移:舊卡的 tag 是 inline #tag,搬進 metadata.tags 並從 md 剝掉。
// 冪等(剝完後再跑 extractTags 為空,不再變動);只改記憶體,磁碟等該卡下次存檔才清。
function migrateInlineTags(
  cards: Parameters<ReturnType<typeof useCardStore.getState>['hydrate']>[0],
): typeof cards {
  return cards.map((c) => {
    const { md, tags } = consumeInlineTags(c.md)
    if (tags.length === 0) return c
    const existing = Array.isArray(c.metadata.tags) ? (c.metadata.tags as string[]) : []
    const merged = Array.from(new Set([...existing, ...tags]))
    return { ...c, md, metadata: { ...c.metadata, tags: merged } }
  })
}

export function hydrateAll(data: {
  cards: Parameters<ReturnType<typeof useCardStore.getState>['hydrate']>[0]
  placements: Parameters<ReturnType<typeof useCardStore.getState>['hydrate']>[1]
  links: Parameters<ReturnType<typeof useLinkStore.getState>['hydrate']>[0]
  sections?: Parameters<ReturnType<typeof useSectionStore.getState>['hydrate']>[0]
}) {
  useCardStore.getState().hydrate(migrateInlineTags(data.cards), data.placements)
  useLinkStore.getState().hydrate(data.links)
  useSectionStore.getState().hydrate(data.sections ?? [])
}

// snapshot PNG 磁碟上限(2026-06-27)。snapshot 是可重生的快取,刪了只是冷啟動慢一點,
// 所以設個上限避免無限長大(目標 10000 張卡時可達 ~3GB)。開機 GC 超標就 LRU 淘汰。
const SNAPSHOT_BUDGET_BYTES = 1.5 * 1024 * 1024 * 1024 // 1.5GB

// Module 級 init promise — useEffect cleanup 不會中斷它,
// StrictMode 雙 mount 兩邊都 await 同一份結果
let initPromise: Promise<void> | null = null

function initApp(): Promise<void> {
  if (initPromise) return initPromise
  initPromise = (async () => {
    const params = new URLSearchParams(window.location.search)
    const seedParam = params.get('seed')
    const seedN = seedParam ? Number.parseInt(seedParam, 10) : NaN

    // 啟動計時:桌面版(fs adapter)讀上千個 .md 檔的成本還沒量過,
    // 這行 log 是量測入口 — 覺得開機慢時看 devtools 就有分段數字
    const t0 = performance.now()

    // 載入 embedding cache(快,不阻塞主流程)
    await loadEmbeddingCache()
    const tEmbedCache = performance.now()

    let tLoad = tEmbedCache
    if (Number.isFinite(seedN) && seedN > 0) {
      // ?seed=N:清空後 seed N 張假卡(同步寫進 DB);?links=1 加上連線負載
      await clearAll()
      const data = generateFakeData(seedN, params.get('links') === '1')
      await seedIntoDb(data)
      tLoad = performance.now()
      hydrateAll(data)
      // e2e 測試鉤子:只在 ?seed= 壓測模式掛上,正常使用不暴露任何 store。
      // Playwright 靠這個跳相機到指定世界座標、量 linkStore mutation 耗時。
      ;(window as unknown as { __cardboxTest?: unknown }).__cardboxTest = {
        panToWorld: (wx: number, wy: number, zoom?: number) =>
          useCameraStore.getState().panToWorld(wx, wy, zoom),
        linkCount: () => useLinkStore.getState().links.size,
        timeAddLink: () => {
          const t0 = performance.now()
          useLinkStore.getState().addLink({
            id: `perf-probe-${t0}`,
            fromId: 'seed-0',
            toId: 'seed-1',
            type: 'manual',
            createdAt: Date.now(),
          })
          return performance.now() - t0
        },
      }
    } else {
      const loaded = await loadAll()
      tLoad = performance.now()
      if (loaded.cards.length === 0) {
        // 第一次開:seed 三張歡迎卡並同步寫入 DB
        const welcome = generateWelcomeData()
        await seedIntoDb(welcome)
        hydrateAll(welcome)
      } else {
        hydrateAll(loaded)
      }
      // e2e 測試鉤子(?e2e=1 才掛):prod build 不 serve /src/ 原始檔,
      // 測試沒辦法 dynamic import store,改從這裡拿。正常使用不暴露。
      if (params.get('e2e') === '1') {
        ;(window as unknown as { __cardboxTest?: unknown }).__cardboxTest = {
          cardStore: useCardStore,
          sectionStore: useSectionStore,
          pushHistory,
        }
      }
    }
    const tHydrate = performance.now()
    const startupLine =
      `[startup] cards=${useCardStore.getState().cards.size} ` +
      `embedCache=${Math.round(tEmbedCache - t0)}ms ` +
      `load=${Math.round(tLoad - tEmbedCache)}ms ` +
      `hydrate=${Math.round(tHydrate - tLoad)}ms ` +
      `total=${Math.round(tHydrate - t0)}ms`
    console.info(startupLine)
    // 桌面版 devtools 不方便開,同一行也寫到 cardbox/startup-last.log —
    // 覺得開機慢時直接看這個檔就有分段數字。量測輔助,寫失敗無所謂
    if ('__TAURI_INTERNALS__' in window) {
      void (async () => {
        try {
          const { writeTextFile } = await import('@tauri-apps/plugin-fs')
          const { cardboxPath } = await import('../persistence/fsAdapter')
          // rel 要含 cardbox/ 前綴:cardboxPath 的 base 是 $APPDATA 本身,
          // 而 fs scope 只放行 **/cardbox/**,少這層會被擋(forbidden path)
          await writeTextFile(
            await cardboxPath('cardbox/startup-last.log'),
            `${new Date().toISOString()} ${startupLine}\n`,
          )
        } catch {
          // 只是量測輔助
        }
      })()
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

        // 磁碟容量上限:孤兒清完後,若 snapshot 總量仍超過上限(目標 10000 張可達 ~3GB),
        // 刪掉最久沒更新的整張卡快照(可重生的快取,刪了只是冷啟動慢一點)。
        const res = await adapter.enforceSnapshotBudget(SNAPSHOT_BUDGET_BYTES)
        if (res.deletedCards > 0) {
          const mb = Math.round(res.freedBytes / (1024 * 1024))
          console.info(`[snapshot] 磁碟超標,LRU 刪 ${res.deletedCards} 張卡快照(釋出 ~${mb}MB)`)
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

    // 閒置預載 Slate 編輯器 chunk:code split 保持主 bundle 小,
    // 但第一次點卡片進編輯不必現場等下載(消除首次進編輯的延遲)
    const preloadEditor = window.setTimeout(() => {
      void import('../card/CardEditor')
    }, 1500)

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
      // ?:快捷鍵總表(打字中不觸發,不然編輯器打問號會彈面板)
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tgt = e.target as HTMLElement | null
        if (
          tgt?.isContentEditable ||
          tgt?.tagName === 'INPUT' ||
          tgt?.tagName === 'TEXTAREA'
        ) {
          return
        }
        e.preventDefault()
        const ui = useUiStore.getState()
        // ? = 開/關設定的「快捷鍵」分頁(2026-07-05:快捷鍵表已收編進設定 modal)
        ui.setSettingsTab(ui.settingsTab === 'shortcuts' ? null : 'shortcuts')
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
      window.clearTimeout(preloadEditor)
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
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          color: '#9aa0a6',
        }}
      >
        <BrandLockup size={44} />
        <span style={{ fontSize: 13, opacity: 0.7 }}>載入中…</span>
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
      <SettingsModal />
      <MultiSelectToolbar />
      <CardContextMenu />
      <CardInfoPanel />
      <CardTagPicker />
      <CanvasContextMenu />
      <SectionContextMenu />
      <FullscreenCard />
      <RightSidebar />
      <AiAssistantPanel />
      <AppDialogs />
      <VersionBadge />
{/* 背景預生 snapshot:跑在看不見的角落,跑完所有卡就自動停止 */}
      <SnapshotPreloader />
    </div>
  )
}
