import { describe, expect, it, vi } from 'vitest'

const dirs = vi.hoisted(() => new Set<string>())
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async () => false,
  copyFile: async () => undefined,
  rename: async () => undefined,
  mkdir: async (p: string) => void dirs.add(p.split('/')[2]),
  readDir: async (p: string) =>
    p.endsWith('backups') ? [...dirs].map((name) => ({ name, isDirectory: true, isFile: false })) : [],
  remove: async (p: string) => void dirs.delete(p.split('/')[2]),
}))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1' }))
vi.mock('../app/dialogStore', () => ({ appToast: vi.fn() }))

describe('自動備份的淘汰', () => {
  it('已經有 5 份升級備份時,剛做好的還原備份不會被刪,刪的是最舊的', async () => {
    const { createDataSafety } = await import('./dataSafety')
    for (let i = 1; i <= 5; i++) dirs.add(`v0.${i}.0-2026010${i}-000000`)
    const safety = createDataSafety(async (rel) => rel)
    const made = await safety.backupData('pre-restore')
    expect([...dirs]).toContain(made)
    expect([...dirs]).not.toContain('v0.1.0-20260101-000000')
    expect(dirs.size).toBe(5)
    // 同步備份只留最新一份,不佔升級備份的名額
    dirs.add('pre-sync-20260101-000000')
    const sync = await safety.backupData('pre-sync')
    expect([...dirs].filter((d) => d.startsWith('pre-sync'))).toEqual([sync])
    expect(dirs.size).toBe(6)
  })
})
