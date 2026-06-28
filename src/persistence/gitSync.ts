import { isTauri } from './tauriEnv'
import { cardboxPath, ROOT } from './fsAdapter'

// Git / GitHub 同步(2026-06-28 需求):資料本來就是 <資料夾>/cardbox 底下的純 .md + index.json,
// 把那個資料夾當成 git repo,就能一鍵 commit + push 到 GitHub。
//
// 設計取捨:
//  - 不裝任何套件,直接 shell 呼叫系統 git(plugin-shell 已是依賴,capabilities 已放行 git)。
//    比 isomorphic-git 省一個套件,且 push 認證直接沿用使用者本機 git 設定(credential helper / SSH)。
//  - repo 根目錄 = <資料夾>/cardbox 本身,所以 GitHub 上的 repo 根直接就是 cards/ + index.json,乾淨。
//  - 「init / 設 remote / 設認證」是 app 外的一次性設定(跟雲端同步資料夾一樣),app 只負責之後的提交推送。

const GIT_ENABLED_KEY = 'cardbox.gitSync'

export function isGitSyncEnabled(): boolean {
  try {
    return localStorage.getItem(GIT_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

export function setGitSyncEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(GIT_ENABLED_KEY, '1')
    else localStorage.removeItem(GIT_ENABLED_KEY)
  } catch {
    /* localStorage 不可用就當沒開,不致命 */
  }
}

// repo 狀態:決定 UI 顯示什麼提示。
//  no-git    找不到 git 執行檔(沒裝 / 不在 PATH)
//  not-repo  資料夾還不是 git repo(沒 git init)
//  no-remote 是 repo 但沒設遠端(push 沒目標)
//  ready     可以提交推送
export type RepoState = 'no-git' | 'not-repo' | 'no-remote' | 'ready'

export type GitResult = {
  ok: boolean
  reason?: string
  noChange?: boolean
}

async function repoDir(): Promise<string> {
  // cardboxPath('cardbox') → <base>/cardbox(abs 會接上原生分隔符)
  return cardboxPath(ROOT)
}

// 只該推卡片內文(cards/*.md)+ index.json(連線/位置/section/向量)。
// snapshots/(可重生縮圖)、backups/(本機備份,git 本身就是版本史)、壞檔備份都不該進 repo,
// 否則 repo 會肥、diff 很亂。推送前確保 .gitignore 存在(已存在就不動,尊重使用者自己改的)。
const GITIGNORE_BODY = [
  '# Cardbox 自動產生:只版本控管卡片內文與 index.json',
  'snapshots/',
  'backups/',
  'index.json.corrupt-*',
  '',
].join('\n')

async function ensureGitignore(): Promise<void> {
  try {
    const { exists, writeTextFile } = await import('@tauri-apps/plugin-fs')
    // 用 cardboxPath 組路徑,避免 Windows 混合分隔符(踩過坑,見 project_tauri_win_fsscope)
    const path = await cardboxPath(`${ROOT}/.gitignore`)
    if (await exists(path)) return
    await writeTextFile(path, GITIGNORE_BODY)
  } catch (err) {
    // 寫不出來不致命:大不了多推了 snapshots,不影響連線資料正確性
    console.warn('[gitSync] 寫 .gitignore 失敗', err)
  }
}

// 跑一條 git 指令。回傳 null = git 執行檔本身叫不起來(沒裝 / 不在 PATH)。
async function run(
  args: string[],
): Promise<{ code: number; stdout: string; stderr: string } | null> {
  try {
    const cwd = await repoDir()
    const { Command } = await import('@tauri-apps/plugin-shell')
    const out = await Command.create('git', args, { cwd }).execute()
    return { code: out.code ?? -1, stdout: out.stdout, stderr: out.stderr }
  } catch (err) {
    console.error('[gitSync] git 執行失敗', args, err)
    return null
  }
}

export async function gitRepoState(): Promise<RepoState> {
  if (!isTauri()) return 'no-git'
  const inside = await run(['rev-parse', '--is-inside-work-tree'])
  if (inside === null) return 'no-git'
  if (inside.code !== 0 || inside.stdout.trim() !== 'true') return 'not-repo'
  const remote = await run(['remote'])
  if (remote === null) return 'no-git'
  if (remote.stdout.trim().length === 0) return 'no-remote'
  return 'ready'
}

// 一鍵提交 + 推送。沒變更時 commit 會回非 0(nothing to commit),那不是錯,
// 仍會嘗試 push(可能有上次沒推成功的本機 commit)。
export async function commitAndPush(): Promise<GitResult> {
  if (!isTauri()) return { ok: false, reason: '此功能僅在桌面版可用' }

  const state = await gitRepoState()
  if (state === 'no-git') {
    return { ok: false, reason: '找不到 git。請先安裝 git 並確認它在系統 PATH 裡。' }
  }
  if (state === 'not-repo') {
    return { ok: false, reason: '資料夾還不是 git repo,請先在資料夾裡 git init 並設好 GitHub 遠端。' }
  }
  if (state === 'no-remote') {
    return { ok: false, reason: '這個 repo 還沒設定遠端(origin),請先 git remote add origin <你的 GitHub repo>。' }
  }

  await ensureGitignore()
  const add = await run(['add', '-A'])
  if (!add || add.code !== 0) {
    return { ok: false, reason: `git add 失敗:${add?.stderr || '無法執行'}` }
  }

  const msg = `cardbox: 自動備份 ${new Date().toISOString()}`
  const commit = await run(['commit', '-m', msg])
  const combined = commit ? `${commit.stdout}\n${commit.stderr}` : ''
  const noChange = /nothing to commit|working tree clean|沒有.*提交/.test(combined)
  if (commit && commit.code !== 0 && !noChange) {
    return { ok: false, reason: `git commit 失敗:${commit.stderr || commit.stdout}` }
  }

  const push = await run(['push'])
  if (!push || push.code !== 0) {
    return { ok: false, reason: `git push 失敗:${push?.stderr || push?.stdout || '無法執行'}` }
  }
  return { ok: true, noChange }
}
