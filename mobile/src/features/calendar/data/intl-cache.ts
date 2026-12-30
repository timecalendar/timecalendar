import { createLruCache, type LruCache } from "./lru-cache"

// Hoisted constructor alias: every formatter created through this cache is
// built at most once per cache key and reused across calls, never rebuilt
// per formatting invocation.
const DateTimeFormatCtor = Intl.DateTimeFormat

/**
 * Bounded LRU cache of `Intl.DateTimeFormat` instances keyed by string
 * (e.g. `${locale}:${zone}`).
 */
export function createDateTimeFormatCache(capacity = 16): {
  get(
    key: string,
    locales: string | string[],
    options: Intl.DateTimeFormatOptions,
  ): Intl.DateTimeFormat
} {
  const cache: LruCache<string, Intl.DateTimeFormat> = createLruCache(capacity)
  return {
    get: (key, locales, options) =>
      cache.getOrCreate(key, () => new DateTimeFormatCtor(locales, options)),
  }
}
