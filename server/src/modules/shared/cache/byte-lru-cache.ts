export type ByteLruCacheOptions = {
  maxEntries: number
  maxBytes: number
}

type Entry<V> = {
  value: V
  bytes: number
}

/**
 * Strictly byte- and entry-bounded LRU cache using JS `Map` insertion order.
 *
 * - Every `get()` refreshes recency.
 * - `set()` evicts least-recently-used entries until both `maxBytes` and
 *   `maxEntries` invariants hold.
 * - Values whose individual byte cost exceeds `maxBytes` are skipped so a
 *   single giant payload can never wipe and blow past the ceiling.
 */
export class ByteLruCache<K, V> {
  private readonly store = new Map<K, Entry<V>>()
  private currentBytes = 0

  constructor(private readonly options: ByteLruCacheOptions) {}

  get size(): number {
    return this.store.size
  }

  get bytes(): number {
    return this.currentBytes
  }

  get(key: K): V | undefined {
    const entry = this.store.get(key)
    if (!entry) return undefined
    this.store.delete(key)
    this.store.set(key, entry)
    return entry.value
  }

  set(key: K, value: V, byteSize: number): void {
    const bytes = Math.max(1, byteSize)
    if (bytes > this.options.maxBytes) {
      this.delete(key)
      return
    }

    const existing = this.store.get(key)
    if (existing) {
      this.currentBytes -= existing.bytes
      this.store.delete(key)
    }

    while (
      this.store.size > 0 &&
      (this.store.size >= this.options.maxEntries ||
        this.currentBytes + bytes > this.options.maxBytes)
    ) {
      const oldestKey = this.store.keys().next().value as K
      const oldest = this.store.get(oldestKey)!
      this.currentBytes -= oldest.bytes
      this.store.delete(oldestKey)
    }

    this.store.set(key, { value, bytes })
    this.currentBytes += bytes
  }

  delete(key: K): boolean {
    const existing = this.store.get(key)
    if (!existing) return false
    this.currentBytes -= existing.bytes
    return this.store.delete(key)
  }

  deleteMatching(predicate: (key: K) => boolean): number {
    let removed = 0
    for (const key of this.store.keys()) {
      if (predicate(key)) {
        this.delete(key)
        removed += 1
      }
    }
    return removed
  }

  clear(): void {
    this.store.clear()
    this.currentBytes = 0
  }
}
