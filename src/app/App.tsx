import { useEffect, useState } from 'react'
import { AiAssistantPanel } from '../ai/AiAssistantPanel'
import { LinkSuggestPanel } from '../ai/LinkSuggestPanel'
import { useLinkSuggest } from '../ai/linkSuggest'
import { CardContextMenu } from '../card/CardContextMenu'
import { CardInfoPanel } from '../card/CardInfoPanel'
import { CardTagPicker } from '../card/CardTagPicker'
import { CanvasContextMenu } from '../canvas/CanvasContextMenu'
import { LinkContextMenu } from '../link/LinkContextMenu'
import { SectionContextMenu } from '../section/SectionContextMenu'
import { FullscreenCard } from '../card/FullscreenCard'
import { InfiniteCanvas } from '../canvas/InfiniteCanvas'
import { Minimap } from '../canvas/Minimap'
import { SnapshotPreloader } from '../canvas/SnapshotPreloader'
import { LeftSidebar } from './LeftSidebar'
import { TopToolbar } from './TopToolbar'
import { ZoomControl } from './ZoomControl'
import { EmptyBoard } from './EmptyBoard'
import { TimeMachineHud } from './TimeMachineHud'
import { VoiceHud } from '../voice/VoiceHud'
import { MultiSelectToolbar } from './MultiSelectToolbar'
import { RightSidebar } from './RightSidebar'
import { ImportModal } from '../import/ImportModal'
import { SettingsModal } from './SettingsModal'
import { AppDialogs } from './AppDialogs'
import { VersionBadge } from './VersionBadge'
import { BrandLockup } from './BrandLogo'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { useSectionStore } from '../section/sectionStore'
import { clearAll, getStorageAdapter, loadAll } from '../persistence/db'
import { consumeInlineTags } from '../tag/tagOps'
import { startAutosave } from '../persistence/autosave'
import { installCloseGuard } from './closeGuard'
import { installAppHotkeys } from './appHotkeys'
import { InitErrorScreen } from './InitErrorScreen'
import { loadEmbeddingCache } from '../search/semantic'
import { seedProgressFromDisk } from '../canvas/cardSnapshotCache'
import { pushHistory } from '../history/historyStore'
import { useCameraStore } from '../store/cameraStore'
import { currentMountBudget } from '../canvas/foveaIds'
import { generateFakeData, generateWelcomeData } from './fakeData'
import { installCameraMemory, restoreOrFitCamera } from './cameraMemory'

// seed 完直接寫進儲存,讓 startAutosave 的 baseline 一致
// (只有 initApp 用;不 export,App.tsx 保持只 export 元件讓 fast refresh 生效)
async function seedIntoDb(data: ReturnType<typeof generateWelcomeData>) {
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
    const existing = Array.isArray(c.metadata.tags) ? c.metadata.tags : []
    const merged = Array.from(new Set([...existing, ...tags]))
    return { ...c, md, metadata: { ...c.metadata, tags: merged } }
  })
}

function hydrateAll(data: {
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

    let tLoad: number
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
        // 幀時間探針(scripts/feel-probes/perf-probe.mjs)每幀推一點,量平移時的 mount 尖峰
        panBy: (dx: number, dy: number) => useCameraStore.getState().panBy(dx, dy),
        // 每幀 mount 預算(foveaIds G3)現在調到多少
        mountBudget: () => currentMountBudget(),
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
      // seed 歡迎卡的三重門(2026-07-17):卡片數 0 還不夠,還要磁碟上真的沒有
      // index.json、且這次載入零讀取失敗。資料夾其實有資料但讀不出來
      // (雲端同步未完成、localStorage 掉了剛從指標檔救回)時,seed 會把
      // 「看起來空」固化成「真的空」,那是感知上的資料全毀。
      const genuineFirstRun =
        loaded.cards.length === 0 &&
        loaded.hadIndexFile !== true &&
        (loaded.readFailures ?? 0) === 0
      if (genuineFirstRun) {
        const welcome = generateWelcomeData()
        await seedIntoDb(welcome)
        hydrateAll(welcome)
      } else {
        hydrateAll(loaded)
      }
      // 相機:回到上次停的地方,沒記錄才對齊整板。只在真實載入這條做:
      // ?seed= 壓測與 e2e 靠相機停在原點。記憶的訂閱放在恢復之後,免得把預設值先寫掉
      restoreOrFitCamera()
      installCameraMemory()
      // e2e 測試鉤子(?e2e=1 才掛):prod build 不 serve /src/ 原始檔,
      // 測試沒辦法 dynamic import store,改從這裡拿。正常使用不暴露。
      if (params.get('e2e') === '1') {
        ;(window as unknown as { __cardboxTest?: unknown }).__cardboxTest = {
          cardStore: useCardStore,
          sectionStore: useSectionStore,
          pushHistory,
          // 分析連結面板:瀏覽器版沒有 AI,測試直接灌結果驗面板與寫入
          linkSuggest: useLinkSuggest,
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
  // H7:啟動失敗的出口(以前任何 initApp 錯誤都停在永遠的「載入中…」)
  const [initError, setInitError] = useState<string | null>(null)
  // 重試計數:+1 讓 init effect 重跑(失敗時 initPromise 已重設,會真的重來)
  const [initAttempt, setInitAttempt] = useState(0)

  useEffect(() => {
    let mounted = true
    initApp()
      .then(() => {
        if (mounted) setReady(true)
      })
      .catch((err: unknown) => {
        // 失敗的 promise 不能留在 initPromise 快取,不然重試 / remount
        // 都拿到同一份失敗結果;重設後下一次 initApp() 才會真的重跑
        initPromise = null
        console.error('[startup] initApp 失敗', err)
        if (mounted) setInitError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      mounted = false
    }
  }, [initAttempt])

  useEffect(() => {
    // 閒置預載 Slate 編輯器 chunk:code split 保持主 bundle 小,
    // 但第一次點卡片進編輯不必現場等下載(消除首次進編輯的延遲)
    const preloadEditor = window.setTimeout(() => {
      void import('../card/CardEditor')
    }, 1500)

    // 關窗 flush(H5):桌面版攔 onCloseRequested 等寫檔完成才關;
    // 瀏覽器版 beforeunload best-effort。細節見 closeGuard.ts
    const uninstallCloseGuard = installCloseGuard()

    // 全域快捷鍵(Ctrl+\ / Ctrl+Z / Ctrl+Enter …),細節見 appHotkeys.ts
    const uninstallHotkeys = installAppHotkeys()

    return () => {
      window.clearTimeout(preloadEditor)
      uninstallCloseGuard()
      uninstallHotkeys()
    }
  }, [])

  if (initError !== null) {
    return (
      <InitErrorScreen
        message={initError}
        onRetry={() => {
          setInitError(null)
          setInitAttempt((n) => n + 1)
        }}
      />
    )
  }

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
          color: 'var(--cb-accent)',
        }}
      >
        <BrandLockup size={44} />
        <span style={{ fontSize: 13, opacity: 0.7 }}>載入中…</span>
      </div>
    )
  }

  return (
    <div id="cardbox-canvas-root">
      {/* 頂部工具列取代了原本的浮動搜尋框與兩側貼邊 tab(卡片庫 / AI 的開關都在工具列上)。
          頂列與左側欄放在白板前面:Tab 順序要跟畫面一樣由上到下、由左到右
          (Windows UIUX 第三次審查第 7 條);疊層靠各自的 z-index,不靠 DOM 順序 */}
      <TopToolbar />
      <LeftSidebar />
      <InfiniteCanvas />
      <Minimap />
      <ZoomControl />
      <EmptyBoard />
      <TimeMachineHud />
      <VoiceHud />
      <ImportModal />
      <SettingsModal />
      <MultiSelectToolbar />
      <CardContextMenu />
      <CardInfoPanel />
      <CardTagPicker />
      <CanvasContextMenu />
      <LinkContextMenu />
      <SectionContextMenu />
      <FullscreenCard />
      <RightSidebar />
      <AiAssistantPanel />
      <LinkSuggestPanel />
      <AppDialogs />
      <VersionBadge />
{/* 背景預生 snapshot:跑在看不見的角落,跑完所有卡就自動停止 */}
      <SnapshotPreloader />
    </div>
  )
}
