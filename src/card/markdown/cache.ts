// LRU 快取(get 移到尾端、滿了驅逐最舊)
// 避免重新解析未變動的卡片 md

export class LRU<K, V> {
  private map = new Map<K, V>()
  private cap: number
  constructor(cap: number) {
    this.cap = cap
  }
  get(k: K): V | undefined {
    const v = this.map.get(k)
    if (v === undefined) return undefined
    this.map.delete(k)
    this.map.set(k, v)
    return v
  }
  set(k: K, v: V): void {
    if (this.map.has(k)) {
      this.map.delete(k)
    } else if (this.map.size >= this.cap) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
    }
    this.map.set(k, v)
  }
}
