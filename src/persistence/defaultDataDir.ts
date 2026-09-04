import { copyFile, exists, mkdir, readDir } from '@tauri-apps/plugin-fs'
import { readDataDirPointer } from './dataDirPointer'
import { defaultDataBase, joinPath as join, legacyDataBase, trimEnd } from './dataDirBases'

// 「筆記資料夾在哪」的唯一解析點(2026-09-04 多米核准,起因是一次真實事故)。
//
// 事故經過:覆蓋安裝 0.1.5 時,Windows 解除安裝步驟把 %APPDATA%\<identifier>
// 整包刪掉 —— 筆記、WebView2 的 localStorage(記著自訂資料夾路徑)、還有那個
// 「專門用來救 localStorage 被清」的指標檔,全在同一個資料夾裡一起消失。
// app 開起來看到空資料夾,就當成全新安裝 seed 了歡迎卡。救生艇綁在船上。
//
// 根本解法:預設資料位置搬出安裝程式碰得到的範圍,放使用者家目錄底下的
// Topoi/。安裝、解除安裝、覆蓋升級都不會動到那裡。
//
// 為什麼不放「文件」:多米的文件資料夾被 OneDrive 接管,雲端同步的
// 「檔案隨選」會把不常開的檔抽成雲端佔位符,app 讀檔就會失敗。要同步的人
// 仍可到設定頁手動把資料夾指到 OneDrive / Google Drive(那條路徑沒變)。
//
// 目錄名 cardbox 沿用不動(fs scope 的 glob 是 **/cardbox,改名要一起改權限)。

// 自訂資料夾的設定鍵。存 localStorage 而非檔案,是為了避開「設定要存哪」的
// 雞生蛋問題;localStorage 會被清掉的那一面,由 dataDirPointer 的指標檔補。
export const DATA_DIR_KEY = 'cardbox.dataDir'

// 資料根目錄的解析順序:
//   1. 使用者自訂資料夾(localStorage)
//   2. 指標檔(localStorage 被清時的自救;新舊兩處都找)
//   3. 預設位置 $HOME/Topoi —— 用它之前先把舊家的資料搬過來
export async function resolveDataBase(): Promise<string> {
  let override: string | null
  try {
    override = localStorage.getItem(DATA_DIR_KEY)
  } catch {
    override = null
  }
  if (override && override.trim().length > 0) return trimEnd(override)

  const pointed = await readDataDirPointer()
  if (pointed) {
    try {
      localStorage.setItem(DATA_DIR_KEY, pointed)
    } catch {
      // 寫不回去就下次啟動再走一次指標檔,不影響本次
    }
    return trimEnd(pointed)
  }

  await migrateLegacyDataIfNeeded()
  return await defaultDataBase()
}

// 把舊家的 cardbox/ 搬到新家。條件很嚴:新家還沒有 index.json、舊家有,
// 才動手 —— 避免任何情況下用舊資料蓋掉新資料。
// 舊家「不刪」,留著當備份(多米要求)。回傳是否真的搬了。
export async function migrateLegacyDataIfNeeded(): Promise<boolean> {
  let newBase: string
  let oldBase: string
  try {
    newBase = await defaultDataBase()
    oldBase = await legacyDataBase()
  } catch {
    return false
  }
  if (newBase === oldBase) return false

  try {
    if (await exists(join(newBase, 'cardbox/index.json'))) return false
    if (!(await exists(join(oldBase, 'cardbox/index.json')))) return false

    await mkdir(join(newBase, 'cardbox/cards'), { recursive: true })

    const oldCards = join(oldBase, 'cardbox/cards')
    if (await exists(oldCards)) {
      const entries = await readDir(oldCards).catch(() => [])
      for (const e of entries) {
        if (!e.isFile || !e.name?.endsWith('.md')) continue
        await copyFile(join(oldCards, e.name), join(newBase, `cardbox/cards/${e.name}`))
      }
    }
    // index.json 最後才複製:中途失敗時新家沒有 index.json,下次啟動會重跑整段搬遷
    for (const name of ['embeddings.json', 'index.json']) {
      const src = join(oldBase, `cardbox/${name}`)
      if (await exists(src)) {
        await copyFile(src, join(newBase, `cardbox/${name}`))
      }
    }
    console.info('[dataDir] 已把資料從 %APPDATA% 搬到', newBase, '(舊的保留當備份)')
    return true
  } catch (err) {
    console.error('[dataDir] 搬遷失敗,這次仍用舊位置', err)
    return false
  }
}
