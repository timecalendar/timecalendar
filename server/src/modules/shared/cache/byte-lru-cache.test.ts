import { ByteLruCache } from "./byte-lru-cache"

describe("ByteLruCache", () => {
  it("enforces maxBytes and evicts least-recently-used entries", () => {
    const cache = new ByteLruCache<string, string>({
      maxEntries: 10,
      maxBytes: 100,
    })

    cache.set("a", "1", 40)
    cache.set("b", "2", 40)
    // Touch "a" so "b" becomes LRU.
    expect(cache.get("a")).toBe("1")

    cache.set("c", "3", 40)
    expect(cache.get("b")).toBeUndefined()
    expect(cache.get("a")).toBe("1")
    expect(cache.get("c")).toBe("3")
    expect(cache.bytes).toBe(80)
  })

  it("enforces maxEntries and ignores single items larger than maxBytes", () => {
    const cache = new ByteLruCache<string, string>({
      maxEntries: 2,
      maxBytes: 100,
    })

    cache.set("a", "1", 10)
    cache.set("b", "2", 10)
    cache.set("c", "3", 10)
    expect(cache.size).toBe(2)
    expect(cache.get("a")).toBeUndefined()

    cache.set("huge", "x", 150)
    expect(cache.get("huge")).toBeUndefined()
    expect(cache.size).toBe(2)
    expect(cache.bytes).toBe(20)
  })
})
