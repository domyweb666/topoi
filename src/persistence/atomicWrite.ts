import { rename, writeTextFile } from '@tauri-apps/plugin-fs'

// 原子寫檔(M8):直接覆寫在斷電 / 當機時會留下半截檔,而卡片 .md 是唯一 source of
// truth(截斷檔會被 parseCardFile 當成殘缺內容,下次 autosave 就寫死成新真相)。
// 先寫 <path>.tmp 再 rename 覆蓋 —— 同目錄同 volume 的 rename 在 NTFS 上是原子的,
// 徹底消掉「寫一半」窗口。.tmp 留在同一目錄也才過收窄後的 **/cardbox/** fs scope
// (capabilities 已放行 fs:allow-rename,見 DECISIONS 2026-06-28)。
// 殘留的 .tmp 無害:loadAll 只認 .md、loadIndex 只讀 index.json,下次寫入會覆蓋。
export async function writeTextFileAtomic(path: string, contents: string): Promise<void> {
  const tmp = `${path}.tmp`
  await writeTextFile(tmp, contents)
  // rename 短退避重試:OneDrive / 防毒常在寫入後的幾十 ms 內短暫鎖住目標檔,
  // 一鎖就 EPERM。三次退避吸收毫秒級鎖窗,吸不掉的(真的壞了)照樣 throw
  // 給上層 autosave 的 toast + 5 秒重試(2026-07-17 Windows 掃描)
  let lastErr: unknown
  for (const delay of [0, 50, 150, 300]) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))
    try {
      await rename(tmp, path)
      return
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}
