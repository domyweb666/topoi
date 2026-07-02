// build 前手動清空 dist,不能用 fs.rmSync({recursive:true}):
// Node 24.13 的 recursive rm 在「路徑含非 ASCII 字元」時會無聲 crash(exit 127),
// vite build 的 emptyOutDir 也踩同一條路 —— 所以 dist 非空時第二次 build 必炸
// (0xC0000409)。這裡改用逐檔 unlink + 空目錄 rmdir,兩者在中文路徑下都正常。
// 清完之後 vite 的 emptyOutDir 面對空目錄,不會再走到遞迴刪除。
import { readdirSync, unlinkSync, rmdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

function rmTree(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) rmTree(p)
    else unlinkSync(p)
  }
  rmdirSync(dir)
}

if (existsSync('dist')) rmTree('dist')
