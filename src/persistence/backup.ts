import { cardboxPath, ROOT } from './fsAdapter'
import { clearAll } from './db'
import { isTauri } from './tauriEnv'

// 需求 1(備份 / 還原):把整份資料(cards/*.md + index.json)打包成單一 .zip,
// 換電腦時匯入還原,連白板位置 / 連結 / section / embedding 一起回來(檔案不變)。
// 桌面版功能 — 直接讀寫 $APPDATA(或自訂)cardbox/ 底下的真實檔案,格式跟 fsAdapter 一致,
// 還原後 reload 就能無痛接上。

const NOT_DESKTOP = '備份 / 還原僅在桌面版可用'

// 匯出整包備份 .zip
export async function exportBackup(): Promise<{ ok: boolean; reason?: string }> {
  if (!isTauri()) return { ok: false, reason: NOT_DESKTOP }

  const { exists, readDir, readTextFile } = await import('@tauri-apps/plugin-fs')
  const { save } = await import('@tauri-apps/plugin-dialog')
  const { invoke } = await import('@tauri-apps/api/core')
  const { default: JSZip } = await import('jszip')

  const zip = new JSZip()

  const cardsDir = await cardboxPath(`${ROOT}/cards`)
  if (await exists(cardsDir)) {
    const entries = await readDir(cardsDir).catch(() => [])
    const folder = zip.folder('cards')!
    for (const e of entries) {
      if (!e.isFile || !e.name?.endsWith('.md')) continue
      const text = await readTextFile(await cardboxPath(`${ROOT}/cards/${e.name}`))
      folder.file(e.name, text)
    }
  }

  const indexPath = await cardboxPath(`${ROOT}/index.json`)
  if (await exists(indexPath)) {
    zip.file('index.json', await readTextFile(indexPath))
  }

  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const defaultName = `topoi-backup-${new Date().toISOString().slice(0, 10)}.zip`
  const path = await save({
    defaultPath: defaultName,
    filters: [{ name: '備份檔', extensions: ['zip'] }],
  })
  if (!path) return { ok: false, reason: '已取消' }
  // path 是使用者在 save 對話框親手選的(多半在 cardbox/ 外),走 Rust 小門寫,繞過收窄的 fs scope
  await invoke('write_external_file', { path, contents: Array.from(bytes) })
  return { ok: true }
}

// 匯入備份 .zip → 覆蓋目前資料 → reload 由 caller 觸發
export async function importBackup(): Promise<{
  ok: boolean
  reason?: string
  needReload?: boolean
}> {
  if (!isTauri()) return { ok: false, reason: NOT_DESKTOP }

  const { open } = await import('@tauri-apps/plugin-dialog')
  const { writeTextFile } = await import('@tauri-apps/plugin-fs')
  const { invoke } = await import('@tauri-apps/api/core')
  const { default: JSZip } = await import('jszip')

  const picked = await open({
    multiple: false,
    filters: [{ name: '備份檔', extensions: ['zip'] }],
    title: '選擇備份 .zip',
  })
  if (!picked || typeof picked !== 'string') return { ok: false, reason: '已取消' }

  // picked 是使用者選的 zip(多半在 cardbox/ 外),走 Rust 小門讀,繞過收窄的 fs scope
  const bytes = new Uint8Array(await invoke<number[]>('read_external_file', { path: picked }))
  const zip = await JSZip.loadAsync(bytes)

  // 驗一下這真的是 Topoi 備份(至少要有 cards/ 或 index.json)
  const cardFiles = Object.keys(zip.files).filter(
    (n) => n.startsWith('cards/') && n.endsWith('.md'),
  )
  const hasIndex = zip.file('index.json') !== null
  if (cardFiles.length === 0 && !hasIndex) {
    return { ok: false, reason: '這不像 Topoi 備份檔(找不到 cards/ 或 index.json)' }
  }

  // 先清掉目前資料(卡片檔 + index + snapshots),再寫回備份內容
  await clearAll()

  for (const name of cardFiles) {
    const text = await zip.file(name)!.async('string')
    const base = name.slice('cards/'.length)
    await writeTextFile(await cardboxPath(`${ROOT}/cards/${base}`), text)
  }
  if (hasIndex) {
    const indexText = await zip.file('index.json')!.async('string')
    await writeTextFile(await cardboxPath(`${ROOT}/index.json`), indexText)
  }

  return { ok: true, needReload: true }
}
