import { describe, expect, it, vi } from "vitest"
import { contentPolicy } from "./content-policy"
import {
  createSsrHtmlCache,
  isCacheablePublicPath,
} from "./ssrHtmlCache.server"

const NONCE_RE = /script-src 'self' 'nonce-([^']+)';/

function makeHtmlResponse(
  nonce: string,
  options: {
    status?: number
    bodyExtra?: string
    headers?: Record<string, string>
  } = {},
) {
  const { status = 200, bodyExtra = "", headers = {} } = options
  const html = `<!doctype html><html><head><script nonce="${nonce}">window.__ENV=1</script></head><body><script nonce="${nonce}">boot()</script>${bodyExtra}</body></html>`
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": contentPolicy({
        nonce,
        backendUrl: "https://api.example.test",
        hotReload: false,
      }),
      ...headers,
    },
  })
}

function makeNonceSequence(prefix: string) {
  let counter = 0
  return () => `${prefix}${String(++counter).padStart(24 - prefix.length, "0")}`
}

describe("isCacheablePublicPath", () => {
  it.each([
    "/",
    "/about",
    "/guides",
    "/privacy-policy",
    "/privacy-policy/en",
    "/support",
    "/support/en",
    "/ecoles",
    "/ecoles/insa-lyon",
    "/universites/lyon-1",
  ])("allows %s", (path) => {
    expect(isCacheablePublicPath(path)).toBe(true)
  })

  it.each([
    "/app",
    "/calendar",
    "/account-deletion",
    "/auth/sign-in",
    "/auth/callback",
    "/csp-report",
    "/_serverFn/abc",
    "/ecoles/",
    "/ecoles/a/b",
    "/assistants/ade",
  ])("rejects %s", (path) => {
    expect(isCacheablePublicPath(path)).toBe(false)
  })
})

describe("createSsrHtmlCache: nonces and coalescing", () => {
  it("caches public SSR HTML and injects a fresh matching CSP nonce on every hit", async () => {
    const nextNonce = makeNonceSequence("nonceValue")
    const cache = createSsrHtmlCache({ createNonce: nextNonce })
    const render = vi.fn(() => Promise.resolve(makeHtmlResponse(nextNonce())))

    const first = await cache.handle(new Request("https://site.test/"), render)
    const second = await cache.handle(new Request("https://site.test/"), render)
    const third = await cache.handle(new Request("https://site.test/"), render)

    expect(render).toHaveBeenCalledTimes(1)

    const results = await Promise.all(
      [first, second, third].map(async (res) => {
        const csp = res.headers.get("content-security-policy") ?? ""
        const nonce = NONCE_RE.exec(csp)?.[1] ?? ""
        const html = await res.text()
        const scriptNonces = [...html.matchAll(/nonce="([^"]+)"/g)].map(
          (match) => match[1],
        )
        return {
          nonce,
          scriptNonces,
          cacheControl: res.headers.get("cache-control") ?? "",
        }
      }),
    )

    // Every response gets a distinct nonce that matches all of its inline scripts.
    expect(new Set(results.map((r) => r.nonce)).size).toBe(3)
    for (const r of results) {
      expect(r.nonce).toBeTruthy()
      expect(r.scriptNonces).toEqual([r.nonce, r.nonce])
      expect(r.cacheControl).not.toMatch(/public|max-age/)
    }
  })

  it("coalesces concurrent misses into a single render and gives each waiter a fresh nonce", async () => {
    const nextNonce = makeNonceSequence("flightNonce")
    const cache = createSsrHtmlCache({ createNonce: nextNonce })

    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const render = vi.fn(async () => {
      await gate
      return makeHtmlResponse(nextNonce())
    })

    const pending = Promise.all([
      cache.handle(new Request("https://site.test/ecoles"), render),
      cache.handle(new Request("https://site.test/ecoles"), render),
      cache.handle(new Request("https://site.test/ecoles"), render),
    ])
    release()
    const responses = await pending

    expect(render).toHaveBeenCalledTimes(1)
    const nonces = await Promise.all(
      responses.map(async (res) => {
        const csp = res.headers.get("content-security-policy") ?? ""
        const nonce = NONCE_RE.exec(csp)?.[1] ?? ""
        const html = await res.text()
        expect(html).toContain(`nonce="${nonce}"`)
        return nonce
      }),
    )
    expect(new Set(nonces).size).toBe(3)
  })
})

describe("createSsrHtmlCache: bypass, bounds, and expiry", () => {
  it("bypasses cache for requests with Cookie, query string, or non-GET methods", async () => {
    const nextNonce = makeNonceSequence("bypassNonce")
    const cache = createSsrHtmlCache({ createNonce: nextNonce })
    const render = vi.fn(() => Promise.resolve(makeHtmlResponse(nextNonce())))

    await cache.handle(new Request("https://site.test/about"), render)
    expect(render).toHaveBeenCalledTimes(1)

    await cache.handle(
      new Request("https://site.test/about", {
        headers: { cookie: "tc_session=abc" },
      }),
      render,
    )
    expect(render).toHaveBeenCalledTimes(2)

    await cache.handle(
      new Request("https://site.test/about?token=secret"),
      render,
    )
    expect(render).toHaveBeenCalledTimes(3)

    await cache.handle(
      new Request("https://site.test/about", { method: "POST" }),
      render,
    )
    expect(render).toHaveBeenCalledTimes(4)

    // Clean GET still hits cache.
    await cache.handle(new Request("https://site.test/about"), render)
    expect(render).toHaveBeenCalledTimes(4)
  })

  it("does not cache non-200 responses, Set-Cookie responses, or non-HTML responses", async () => {
    const nextNonce = makeNonceSequence("noCacheNonc")
    const cache = createSsrHtmlCache({ createNonce: nextNonce })

    const render404 = vi.fn(() =>
      Promise.resolve(makeHtmlResponse(nextNonce(), { status: 404 })),
    )
    await cache.handle(
      new Request("https://site.test/ecoles/missing"),
      render404,
    )
    await cache.handle(
      new Request("https://site.test/ecoles/missing"),
      render404,
    )
    expect(render404).toHaveBeenCalledTimes(2)

    const renderCookie = vi.fn(() =>
      Promise.resolve(
        makeHtmlResponse(nextNonce(), {
          headers: { "Set-Cookie": "tc_session=1; HttpOnly" },
        }),
      ),
    )
    await cache.handle(new Request("https://site.test/guides"), renderCookie)
    await cache.handle(new Request("https://site.test/guides"), renderCookie)
    expect(renderCookie).toHaveBeenCalledTimes(2)

    const renderJson = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    )
    await cache.handle(new Request("https://site.test/support"), renderJson)
    await cache.handle(new Request("https://site.test/support"), renderJson)
    expect(renderJson).toHaveBeenCalledTimes(2)
  })

  it("enforces TTL expiry and bounded entry and byte limits", async () => {
    let clock = 1_000
    const nextNonce = makeNonceSequence("ttlBoundNon")
    const cache = createSsrHtmlCache({
      ttlMs: 5_000,
      maxEntries: 2,
      maxBytes: 1_024,
      now: () => clock,
      createNonce: nextNonce,
    })
    const render = vi.fn(() => Promise.resolve(makeHtmlResponse(nextNonce())))

    await cache.handle(new Request("https://site.test/"), render)
    await cache.handle(new Request("https://site.test/about"), render)
    expect(cache.stats().entries).toBe(2)

    // Evicts oldest ("/") when adding a third entry.
    await cache.handle(new Request("https://site.test/guides"), render)
    expect(cache.stats().entries).toBe(2)

    // "/" was evicted, so it re-renders.
    await cache.handle(new Request("https://site.test/"), render)
    expect(render).toHaveBeenCalledTimes(4)

    // Advance past TTL: cached entry expires and re-renders.
    clock += 6_000
    await cache.handle(new Request("https://site.test/"), render)
    expect(render).toHaveBeenCalledTimes(5)

    // Oversized HTML (> maxBytes) is not cached.
    const renderHuge = vi.fn(() =>
      Promise.resolve(
        makeHtmlResponse(nextNonce(), { bodyExtra: "x".repeat(2_000) }),
      ),
    )
    await cache.handle(new Request("https://site.test/support"), renderHuge)
    await cache.handle(new Request("https://site.test/support"), renderHuge)
    expect(renderHuge).toHaveBeenCalledTimes(2)
  })
})
