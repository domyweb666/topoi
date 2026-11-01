import { DATA_DIR_KEY, flushEmbeddingsNow, flushIndexNow, ROOT } from './fsAdapter'
import { clearDataDirPointer, writeDataDirPointer } from './dataDirPointer'
import { defaultDataBase } from './dataDirBases'
import { flushNow } from './autosave'
import { isTauri } from './tauriEnv'

// 需求 1(雲端資料夾):讓使用者把資料夾指到 Google Drive / Dropbox / OneDrive 等
// 同步資料夾,兩台電腦開同一份、檔案永遠一致。設定存在 localStorage(見 fsAdapter)。
//
// 切換流程:
//  1. 選一個資料夾 newBase
//  2. 若 newBase/cardbox/index.json 已存在 → 直接讀那邊既有資料(另一台機器同步來的)
//  3. 否則 → 把目前資料(cards/*.md + index.json)複製過去,再切過去
//  4. 設 localStorage + reload,讓 app 從新位置重新 hydrate

function sep(p: string): string {
  // 「開頭是不是 /」而非 includes('\\'):理由同 fsAdapter.abs(mac 檔名可含 \)
  return p.startsWith('/') ? '/' : '\\'
}
function join(base: string, rel: string): string {
  const s = sep(base)
  return base.replace(/[\\/]+$/, '') + s + rel.split('/').join(s)
}

export function getDataDirOverride(): string | null {
  try {
    const v = localStorage.getItem(DATA_DIR_KEY)
    return v && v.trim().length > 0 ? v : null
  } catch {
    return null
  }
}

// 顯示用:目前生效的資料根目錄(含 cardbox 子層)
export async function getEffectiveDataDir(): Promise<string> {
  const override = getDataDirOverride()
  const base = override ?? (await defaultDataBase())
  return join(base.replace(/[\\/]+$/, ''), ROOT)
}

export function isUsingCustomDir(): boolean {
  return getDataDirOverride() !== null
}

// 把 srcBase/cardbox 底下的 cards/*.md、index.json、embeddings.json 複製到 dstBase/cardbox,其他一律不帶
// (backups/、舊版留下的 snapshots/ 縮圖快取)。
// embeddings.json 雖也是可重生快取,但體積小、重算很慢(5000 卡要跑很久),帶著走。
async function copyCardboxData(srcBase: string, dstBase: string): Promise<void> {
  const { exists, mkdir, readDir, readTextFile, writeTextFile } = await import(
    '@tauri-apps/plugin-fs'
  )
  const srcCards = join(srcBase, `${ROOT}/cards`)
  const dstCards = join(dstBase, `${ROOT}/cards`)
  await mkdir(dstCards, { recursive: true })

  if (await exists(srcCards)) {
    const entries = await readDir(srcCards).catch(() => [])
    for (const e of entries) {
      if (!e.isFile || !e.name?.endsWith('.md')) continue
      const text = await readTextFile(join(srcCards, e.name))
      await writeTextFile(join(dstCards, e.name), text)
    }
  }

  for (const name of ['index.json', 'embeddings.json']) {
    const src = join(srcBase, `${ROOT}/${name}`)
    if (await exists(src)) {
      const text = await readTextFile(src)
      await writeTextFile(join(dstBase, `${ROOT}/${name}`), text)
    }
  }
}

// 讓使用者選資料夾並切過去。回傳是否需要 reload(成功切換 → true)。
export async function chooseDataFolder(): Promise<{
  ok: boolean
  changed: boolean
  reason?: string
}> {
  if (!isTauri()) {
    return { ok: false, changed: false, reason: '此功能僅在桌面版可用' }
  }
  const { open } = await import('@tauri-apps/plugin-dialog')
  const picked = await open({ directory: true, multiple: false, title: '選擇資料夾' })
  if (!picked || typeof picked !== 'string') {
    return { ok: false, changed: false, reason: '已取消' }
  }
  const newBase = picked.replace(/[\\/]+$/, '')

  const currentBase = (getDataDirOverride() ?? (await defaultDataBase())).replace(/[\\/]+$/, '')
  if (newBase === currentBase) {
    return { ok: true, changed: false, reason: '已經是這個資料夾' }
  }

  // M11:接下來直接讀磁碟複製(或就地切走),先把 1s debounce / in-flight index 寫入
  // 全部落盤,否則搬過去(或留在原地)的資料會少掉最近幾秒的變更
  await flushNow()
  await flushIndexNow()
  await flushEmbeddingsNow()

  const { exists } = await import('@tauri-apps/plugin-fs')
  const targetIndex = join(newBase, `${ROOT}/index.json`)
  const targetHasData = await exists(targetIndex)

  if (!targetHasData) {
    // 新位置沒資料 → 把目前的搬過去,避免使用者以為資料不見了
    try {
      await copyCardboxData(currentBase, newBase)
    } catch (err) {
      return {
        ok: false,
        changed: false,
        reason:
          `沒有搬過去(${err instanceof Error ? err.message : String(err)})。` +
          '藕記還是用原本的資料夾,卡片都在;確認新資料夾可以寫入、空間夠,再試一次',
      }
    }
  }

  try {
    localStorage.setItem(DATA_DIR_KEY, newBase)
  } catch {
    return { ok: false, changed: false, reason: '無法寫入設定' }
  }
  // 指標檔第二保險:localStorage 被磁碟清理/重灌 WebView2 清掉時靠它救回設定
  await writeDataDirPointer(newBase)
  return { ok: true, changed: true }
}

// 改回預設($APPDATA)。不搬資料 — 只切位置,reload 後讀預設位置的資料。
export function resetDataFolder(): { changed: boolean } {
  if (getDataDirOverride() === null) return { changed: false }
  try {
    localStorage.removeItem(DATA_DIR_KEY)
  } catch {
    return { changed: false }
  }
  // 指標檔同步清掉,否則下次啟動又從指標檔把自訂資料夾撿回來
  void clearDataDirPointer()
  return { changed: true }
}
