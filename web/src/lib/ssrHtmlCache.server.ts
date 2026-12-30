import { generateNonce } from "./content-policy"

/**
 * In-memory, short-TTL SSR HTML cache for stateless public pages.
 *
 * Responses are never served with `Cache-Control: public` because every HTML
 * response carries a cryptographic CSP nonce. Instead, the server caches the
 * rendered HTML as pre-encoded UTF-8 chunks split around its template nonce and
 * splices a fresh nonce into both the HTML body and `Content-Security-Policy`
 * header on every hit with zero per-request UTF-8 re-encoding.
 */

const PUBLIC_EXACT_PATHS = new Set([
  "/",
  "/about",
  "/guides",
  "/privacy-policy",
  "/privacy-policy/en",
  "/support",
  "/support/en",
  "/ecoles",
])

const PUBLIC_SCHOOL_PATH_RE = /^\/(?:ecoles|universites)\/[^/\s]{1,180}$/
const CSP_NONCE_RE = /'nonce-([A-Za-z0-9+/=]{16,})'/
const PRIVATE_CACHE_RE = /\b(?:no-store|private)\b/i

export const DEFAULT_SSR_CACHE_TTL_MS = 60_000
export const DEFAULT_SSR_CACHE_MAX_ENTRIES = 128
export const DEFAULT_SSR_CACHE_MAX_BYTES = 16 * 1024 * 1024

type CachedSsrEntry = {
  status: number
  headers: readonly (readonly [string, string])[]
  cspParts: readonly string[]
  htmlChunks: readonly Uint8Array[]
  staticBytes: number
  byteLength: number
  expiresAt: number
}

export type SsrHtmlCacheOptions = {
  ttlMs?: number
  maxEntries?: number
  maxBytes?: number
  now?: () => number
  createNonce?: () => string
  isEnabled?: () => boolean
}

export type SsrHtmlCache = {
  handle: (
    request: Request,
    render: () => Promise<Response>,
  ) => Promise<Response>
  clear: () => void
  stats: () => { entries: number; bytes: number }
}

export function isCacheablePublicPath(pathname: string): boolean {
  return (
    PUBLIC_EXACT_PATHS.has(pathname) || PUBLIC_SCHOOL_PATH_RE.test(pathname)
  )
}

function spliceNonceIntoChunks(
  chunks: readonly Uint8Array[],
  staticBytes: number,
  nonce: string,
): Uint8Array<ArrayBuffer> {
  const nonceBytes = Buffer.from(nonce, "utf8")
  const totalBytes = staticBytes + nonceBytes.byteLength * (chunks.length - 1)
  const output = new Uint8Array(totalBytes)
  let offset = 0
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) {
      output.set(nonceBytes, offset)
      offset += nonceBytes.byteLength
    }
    const chunk = chunks[i]!
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

function buildFreshResponse(
  entry: CachedSsrEntry,
  method: string,
  nonce: string,
): Response {
  const headers = new Headers()
  for (const [name, value] of entry.headers) headers.append(name, value)
  headers.set("Content-Security-Policy", entry.cspParts.join(nonce))
  if (method === "HEAD") {
    return new Response(null, { status: entry.status, headers })
  }
  const body = spliceNonceIntoChunks(entry.htmlChunks, entry.staticBytes, nonce)
  headers.set("Content-Length", String(body.byteLength))
  return new Response(body, { status: entry.status, headers })
}

function extractCacheableHeaders(
  headers: Headers,
): readonly (readonly [string, string])[] {
  const kept: [string, string][] = []
  headers.forEach((value, name) => {
    const lower = name.toLowerCase()
    if (
      lower === "content-security-policy" ||
      lower === "content-length" ||
      lower === "transfer-encoding"
    )
      return
    kept.push([name, value])
  })
  return kept
}

export function createSsrHtmlCache(
  options: SsrHtmlCacheOptions = {},
): SsrHtmlCache {
  const ttlMs = options.ttlMs ?? DEFAULT_SSR_CACHE_TTL_MS
  const maxEntries = options.maxEntries ?? DEFAULT_SSR_CACHE_MAX_ENTRIES
  const maxBytes = options.maxBytes ?? DEFAULT_SSR_CACHE_MAX_BYTES
  const now = options.now ?? Date.now
  const makeNonce = options.createNonce ?? generateNonce
  const isEnabled = options.isEnabled ?? (() => true)

  const entries = new Map<string, CachedSsrEntry>()
  const inFlight = new Map<string, Promise<CachedSsrEntry | null>>()
  let totalBytes = 0

  const evict = (key: string) => {
    const existing = entries.get(key)
    if (!existing) return
    entries.delete(key)
    totalBytes -= existing.byteLength
  }

  const store = (key: string, entry: CachedSsrEntry) => {
    if (entry.byteLength > maxBytes || maxEntries <= 0) return
    evict(key)
    while (
      entries.size >= maxEntries ||
      (entries.size > 0 && totalBytes + entry.byteLength > maxBytes)
    ) {
      const oldestKey = entries.keys().next().value
      if (oldestKey === undefined) break
      evict(oldestKey)
    }
    if (totalBytes + entry.byteLength > maxBytes) return
    entries.set(key, entry)
    totalBytes += entry.byteLength
  }

  const getFresh = (key: string): CachedSsrEntry | null => {
    const entry = entries.get(key)
    if (!entry) return null
    if (entry.expiresAt <= now()) {
      evict(key)
      return null
    }
    // Refresh LRU recency.
    entries.delete(key)
    entries.set(key, entry)
    return entry
  }

  const handle = async (
    request: Request,
    render: () => Promise<Response>,
  ): Promise<Response> => {
    if (!isEnabled()) return render()

    const method = request.method.toUpperCase()
    if (method !== "GET" && method !== "HEAD") return render()

    if (
      request.headers.get("cookie") ||
      request.headers.get("authorization") ||
      request.headers.has("x-tsr-serverfn")
    )
      return render()

    const url = new URL(request.url)
    if (url.search !== "" || !isCacheablePublicPath(url.pathname))
      return render()

    const key = url.pathname
    const cached = getFresh(key)
    if (cached) return buildFreshResponse(cached, method, makeNonce())

    // Never populate the cache from a HEAD request, whose body may be empty.
    if (method === "HEAD") return render()

    const pending = inFlight.get(key)
    if (pending) {
      const shared = await pending
      if (shared) return buildFreshResponse(shared, method, makeNonce())
      return render()
    }

    let resolvePending!: (entry: CachedSsrEntry | null) => void
    const pendingPromise = new Promise<CachedSsrEntry | null>((resolve) => {
      resolvePending = resolve
    })
    inFlight.set(key, pendingPromise)

    let settled = false
    const finishPending = (entry: CachedSsrEntry | null) => {
      if (settled) return
      settled = true
      inFlight.delete(key)
      resolvePending(entry)
    }

    try {
      const response = await render()
      const contentType = response.headers.get("content-type") ?? ""
      const cacheControl = response.headers.get("cache-control") ?? ""
      const csp = response.headers.get("content-security-policy") ?? ""
      const templateNonce = CSP_NONCE_RE.exec(csp)?.[1]

      const isCacheableResponse =
        response.status === 200 &&
        contentType.toLowerCase().includes("text/html") &&
        !response.headers.has("set-cookie") &&
        !response.headers.has("content-encoding") &&
        !PRIVATE_CACHE_RE.test(cacheControl) &&
        Boolean(templateNonce)

      if (!isCacheableResponse || !templateNonce) {
        finishPending(null)
        return response
      }

      const html = await response.text()
      const htmlParts = html.split(templateNonce)
      const cspParts = csp.split(templateNonce)

      if (htmlParts.length < 2 || cspParts.length < 2) {
        finishPending(null)
        return new Response(html, {
          status: response.status,
          headers: response.headers,
        })
      }

      const htmlChunks = htmlParts.map((part) => Buffer.from(part, "utf8"))
      let staticBytes = 0
      for (const chunk of htmlChunks) staticBytes += chunk.byteLength
      const byteLength =
        staticBytes +
        Buffer.byteLength(templateNonce, "utf8") * (htmlChunks.length - 1)

      const entry: CachedSsrEntry = {
        status: response.status,
        headers: extractCacheableHeaders(response.headers),
        cspParts,
        htmlChunks,
        staticBytes,
        byteLength,
        expiresAt: now() + ttlMs,
      }
      store(key, entry)
      finishPending(entry)

      return new Response(html, {
        status: response.status,
        headers: response.headers,
      })
    } catch (error) {
      finishPending(null)
      throw error
    }
  }

  return {
    handle,
    clear: () => {
      entries.clear()
      totalBytes = 0
    },
    stats: () => ({ entries: entries.size, bytes: totalBytes }),
  }
}
