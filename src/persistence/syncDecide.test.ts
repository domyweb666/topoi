import { describe, expect, it } from 'vitest'
import { decide, type Snapshot } from './syncDecide'

const snap = (id: string, ancestors: string[] = [], extra: Partial<Snapshot> = {}): Snapshot => ({
  app: 'ouji-sync',
  format: 1,
  schemaVersion: 2,
  id,
  ancestors,
  deviceName: 'PC',
  createdAt: 1,
  size: 1,
  sha256: '',
  fp: `fp-${id}`,
  cards: 1,
  placements: 1,
  ...extra,
})
const on = (id: string) => ({ baseId: id, baseFp: `fp-${id}` })
const none = { baseId: null, baseFp: null }
const local = (fp: string, extra = {}) => ({ fp, empty: false, lost: false, ...extra })

describe('decide', () => {
  it('資料夾是空的:有卡就寫,沒卡不寫', () => {
    expect(decide([], none, local('x')).state).toBe('local_changed')
    expect(decide([], none, local('x', { empty: true })).state).toBe('empty')
  })

  it('最新的就是我的基準', () => {
    expect(decide([snap('a')], on('a'), local('fp-a')).state).toBe('synced')
    expect(decide([snap('a')], on('a'), local('改過')).state).toBe('local_changed')
  })

  it('對方從我這份長出來:我沒改可以載入,我改過就是衝突', () => {
    const snaps = [snap('a'), snap('b', ['a'])]
    expect(decide(snaps, on('a'), local('fp-a')).state).toBe('remote_newer')
    expect(decide(snaps, on('a'), local('改過')).state).toBe('conflict')
  })

  it('我的基準已經被清掉,靠祖先名單還是接得上', () => {
    expect(decide([snap('z', ['a', 'b'])], on('a'), local('fp-a')).state).toBe('remote_newer')
  })

  it('兩台同時寫出兩份:衝突', () => {
    const snaps = [snap('a'), snap('b', ['a']), snap('c', ['a'])]
    expect(decide(snaps, on('b'), local('fp-b')).state).toBe('conflict')
    expect(decide(snaps, on('a'), local('fp-a')).state).toBe('conflict')
  })

  it('沒選的那份標成被取代後,當時在用它的電腦接得上', () => {
    const snaps = [snap('a'), snap('b', ['a'], { supersededBy: 'c' }), snap('c', ['a'])]
    expect(decide(snaps, on('b'), local('fp-b')).state).toBe('remote_newer')
  })

  it('第一次接上:空的直接載入,有卡就問,內容一樣就直接接', () => {
    expect(decide([snap('a')], none, local('x', { empty: true })).state).toBe('remote_newer')
    expect(decide([snap('a')], none, local('x')).state).toBe('conflict')
    expect(decide([snap('a')], none, local('fp-a')).state).toBe('same')
  })

  it('這台資料忽然不見:不准寫出去,就算最新的那份是自己寫的', () => {
    expect(decide([snap('a')], on('a'), local('空', { empty: true, lost: true })).state).toBe('conflict')
  })
})
