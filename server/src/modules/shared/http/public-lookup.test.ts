import dgram from "node:dgram"
import dns from "node:dns"
import { gzipFastAsync } from "modules/shared/http/accept-encoding"
import {
  clearPublicLookupCacheForTests,
  lookupPublicAddress,
  MAX_POSITIVE_TTL_MS,
  MIN_POSITIVE_TTL_MS,
  PublicDnsResolver,
  setPublicLookupResolverForTests,
  SLOW_LOOKUP_MS,
} from "modules/shared/http/public-lookup"

const HOUR = 60 * 60 * 1000

type Answer = {
  addresses?: string[]
  addresses6?: string[]
  ttl?: number
  code?: string
  after?: number
}

const makeDnsError = (code: string) =>
  Object.assign(new Error(`query ${code}`), { code })

describe("the addresses of a school", () => {
  let answers: Answer[]
  let name: string
  let names = 0
  let resolve4Mock: jest.Mock
  let resolve6Mock: jest.Mock
  let getServersMock: jest.Mock
  let lookupSpy: jest.SpyInstance

  beforeEach(() => {
    jest.useFakeTimers()
    clearPublicLookupCacheForTests()
    name = `school-${++names}.example`

    const nextAnswer = () =>
      answers.length > 1 ? answers.shift()! : answers[0]

    resolve4Mock = jest.fn(
      () =>
        new Promise<dns.RecordWithTtl[]>((resolve, reject) => {
          const { addresses = [], ttl = 0, code, after = 0 } = nextAnswer()
          setTimeout(() => {
            if (code) reject(makeDnsError(code))
            else resolve(addresses.map((address) => ({ address, ttl })))
          }, after)
        }),
    )

    resolve6Mock = jest.fn(() => Promise.reject(makeDnsError("ENODATA")))

    getServersMock = jest.fn(() => ["1.1.1.1"])

    setPublicLookupResolverForTests({
      resolve4: resolve4Mock as unknown as PublicDnsResolver["resolve4"],
      resolve6: resolve6Mock as unknown as PublicDnsResolver["resolve6"],
      getServers: getServersMock,
    })

    // Default fallback spy so ENOTFOUND in fake-timer tests never touches OS DNS.
    lookupSpy = jest.spyOn(dns, "lookup").mockImplementation(((
      _name: string,
      _options: object,
      callback: (error: Error | null) => void,
    ) => {
      callback(makeDnsError("ENOTFOUND"))
    }) as never)
  })

  afterEach(() => {
    setPublicLookupResolverForTests(undefined)
    clearPublicLookupCacheForTests()
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  /** What a lookup gives, and after how long. The last answer repeats. */
  const find = async (
    next: Answer | Answer[],
    hostname = name,
    options: dns.LookupOptions = { all: true },
  ) => {
    answers = [next].flat()
    resolve4Mock.mockClear()
    resolve6Mock.mockClear()
    lookupSpy.mockClear()
    const startedAt = Date.now()
    const callback = jest.fn()
    let took: number | undefined
    lookupPublicAddress(hostname, options, (...result) => {
      took = Date.now() - startedAt
      callback(...result)
    })
    await jest.advanceTimersByTimeAsync(5_000)
    expect(callback).toHaveBeenCalledTimes(1)
    const [error, addresses] = callback.mock.calls[0]
    return {
      took,
      found: error
        ? (error.code ?? error.reason)
        : Array.isArray(addresses)
          ? addresses.map(({ address }: dns.LookupAddress) => address)
          : [addresses],
    }
  }

  const slow = { addresses: ["1.1.1.1"], after: 2_000 }

  it("waits for a slow name server the first time", async () => {
    expect(await find(slow)).toEqual({ took: 2_000, found: ["1.1.1.1"] })
    expect(resolve4Mock).toHaveBeenCalledTimes(3)
    expect(lookupSpy).not.toHaveBeenCalled()
  })

  it("asks again when it knows no address", async () => {
    expect(await find([slow, { addresses: ["8.8.8.8"], after: 30 }])).toEqual({
      took: SLOW_LOOKUP_MS + 30,
      found: ["8.8.8.8"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(2)
    expect(lookupSpy).not.toHaveBeenCalled()
  })

  it("asks once when the answer comes in time or is known", async () => {
    await find({ addresses: ["1.1.1.1"], after: 300 })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
    await find(slow)
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
  })

  it("does not ask again once the request stopped", async () => {
    answers = [slow]
    const request = new AbortController()
    lookupPublicAddress(name, {}, () => undefined, request.signal)
    await jest.advanceTimersByTimeAsync(SLOW_LOOKUP_MS - 100)
    request.abort()
    await jest.advanceTimersByTimeAsync(5_000)
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
  })

  it("waits for the other lookups when one fails for the moment", async () => {
    const failed = { code: "ETIMEOUT", after: 600 }
    expect(await find([failed, failed, slow])).toEqual({
      took: 2 * SLOW_LOOKUP_MS + 2_000,
      found: ["1.1.1.1"],
    })
    expect(lookupSpy).not.toHaveBeenCalled()

    name = `other-${name}`
    expect(await find(failed)).toEqual({
      took: 2 * SLOW_LOOKUP_MS + 600,
      found: "EAI_AGAIN",
    })
    expect(lookupSpy).not.toHaveBeenCalled()
  })

  it("gives the known address when the name server is slow", async () => {
    await find({ addresses: ["1.1.1.1"] })
    expect(await find({ addresses: ["8.8.8.8"], after: 2_000 })).toEqual({
      took: SLOW_LOOKUP_MS,
      found: ["1.1.1.1"],
    })
    // The late answer serves the next time.
    expect((await find(slow)).found).toEqual(["8.8.8.8"])
  })

  it("prefers a new address that comes in time", async () => {
    await find({ addresses: ["1.1.1.1"] })
    expect(await find({ addresses: ["8.8.8.8"], after: 300 })).toEqual({
      took: 300,
      found: ["8.8.8.8"],
    })
  })

  it("gives the known address when the name server has a problem", async () => {
    expect((await find({ code: "ESERVFAIL" })).found).toBe("EAI_AGAIN")
    await find({ addresses: ["1.1.1.1"] })
    for (let i = 0; i < 2; i++)
      expect((await find({ code: "ETIMEOUT" })).found).toEqual(["1.1.1.1"])
    expect(lookupSpy).not.toHaveBeenCalled()
  })

  it.each<[string, Answer, string]>([
    ["no longer exists", { code: "ENOTFOUND" }, "ENOTFOUND"],
    ["has no address left", { addresses: [] }, "ENOTFOUND"],
    ["leads to a private address", { addresses: ["10.0.0.8"] }, "private"],
  ])("forgets a name that %s", async (_, next, reason) => {
    await find({ addresses: ["1.1.1.1"] })
    expect((await find(next)).found).toBe(reason)
    expect((await find(slow)).took).toBe(2_000)
    // The same news, too late for this lookup, counts for the next one.
    expect((await find({ ...next, after: 2_000 })).found).toEqual(["1.1.1.1"])
    expect((await find(slow)).took).toBe(2_000)
  })

  it("forgets an address after a day", async () => {
    await find({ addresses: ["1.1.1.1"] })
    await jest.advanceTimersByTimeAsync(23 * HOUR)
    expect((await find(slow)).took).toBe(SLOW_LOOKUP_MS)
    await jest.advanceTimersByTimeAsync(25 * HOUR)
    expect((await find(slow)).took).toBe(2_000)
  })

  it("keeps a limited number of names, the last ones", async () => {
    await find({ addresses: ["1.1.1.1"] }, "first.example")
    await find({ addresses: ["1.1.1.1"] }, "second.example")
    for (let i = 0; i < 998; i++) {
      answers = [{ addresses: ["1.1.1.1"] }]
      lookupPublicAddress(`other-${i}.example`, {}, () => undefined)
    }
    await jest.advanceTimersByTimeAsync(10)
    await find({ addresses: ["1.1.1.1"] }, "last.example")
    expect((await find(slow, "second.example")).took).toBe(SLOW_LOOKUP_MS)
    expect((await find(slow, "first.example")).took).toBe(2_000)
  })

  it("caches positive c-ares answers within the clamped TTL window (30s to 300s)", async () => {
    // Note: find() advances fake timers by 5_000 ms on each call.
    // TTL below minimum (5s) is clamped up to MIN_POSITIVE_TTL_MS (30s).
    expect(await find({ addresses: ["1.1.1.1"], ttl: 5 })).toEqual({
      took: 0,
      found: ["1.1.1.1"],
    })
    await jest.advanceTimersByTimeAsync(MIN_POSITIVE_TTL_MS - 6_000)
    expect(await find({ addresses: ["8.8.8.8"], ttl: 60 })).toEqual({
      took: 0,
      found: ["1.1.1.1"],
    })
    expect(resolve4Mock).not.toHaveBeenCalled()

    // Once expired, queries again and clamps long TTL (3600s) to MAX_POSITIVE_TTL_MS (300s).
    await jest.advanceTimersByTimeAsync(2_000)
    expect(await find({ addresses: ["8.8.8.8"], ttl: 3600 })).toEqual({
      took: 0,
      found: ["8.8.8.8"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)

    await jest.advanceTimersByTimeAsync(MAX_POSITIVE_TTL_MS - 6_000)
    expect(await find({ addresses: ["9.9.9.9"], ttl: 60 })).toEqual({
      took: 0,
      found: ["8.8.8.8"],
    })
    expect(resolve4Mock).not.toHaveBeenCalled()

    await jest.advanceTimersByTimeAsync(2_000)
    expect(await find({ addresses: ["9.9.9.9"], ttl: 60 })).toEqual({
      took: 0,
      found: ["9.9.9.9"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
  })

  it("combines IPv4 and IPv6 answers and refuses if any returned address is private", async () => {
    resolve6Mock.mockImplementation(() =>
      Promise.resolve([{ address: "2606:4700:4700::1111", ttl: 120 }]),
    )
    expect(await find({ addresses: ["1.1.1.1"], ttl: 60 })).toEqual({
      took: 0,
      found: ["1.1.1.1", "2606:4700:4700::1111"],
    })

    // Private IPv6 alongside public IPv4 must still be refused.
    clearPublicLookupCacheForTests()
    resolve6Mock.mockImplementation(() =>
      Promise.resolve([{ address: "fd00::1", ttl: 120 }]),
    )
    expect((await find({ addresses: ["1.1.1.1"], ttl: 60 })).found).toBe(
      "private",
    )
  })

  it("falls back to dns.lookup for local names on ENOTFOUND, and skips dns.lookup for external production ENOTFOUND", async () => {
    const savedEnv = process.env.NODE_ENV
    try {
      process.env.NODE_ENV = "production"
      lookupSpy.mockImplementation(((
        _name: string,
        _options: object,
        callback: (error: null, addresses: dns.LookupAddress[]) => void,
      ) => {
        callback(null, [{ address: "1.1.1.1", family: 4 }])
      }) as never)

      // External domain in production: no dns.lookup fallback on ENOTFOUND.
      expect(
        (await find({ code: "ENOTFOUND" }, "missing.univ-paris.fr")).found,
      ).toBe("ENOTFOUND")
      expect(lookupSpy).not.toHaveBeenCalled()

      // Local / hosts-file name: falls back to dns.lookup on ENOTFOUND.
      expect(
        (await find({ code: "ENOTFOUND" }, "my-local-service")).found,
      ).toEqual(["1.1.1.1"])
      expect(lookupSpy).toHaveBeenCalledTimes(1)
    } finally {
      process.env.NODE_ENV = savedEnv
    }
  })

  it("preserves usable addresses on partial transient failure (A timeout + AAAA ok) without caching IPv6-only", async () => {
    const host = "partial-v4-timeout.univ-paris.fr"
    resolve6Mock.mockImplementation(() =>
      Promise.resolve([{ address: "2606:4700:4700::1111", ttl: 300 }]),
    )

    // A times out transiently while AAAA succeeds: return AAAA for this attempt,
    // but do NOT populate fresh cache so IPv4 recovery is picked up immediately.
    expect(await find({ code: "ETIMEOUT" }, host)).toEqual({
      took: 0,
      found: ["2606:4700:4700::1111"],
    })

    // Next attempt must query DNS again (not hit fresh cache) and get both families.
    expect(await find({ addresses: ["1.1.1.1"], ttl: 300 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1", "2606:4700:4700::1111"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
    expect(resolve6Mock).toHaveBeenCalledTimes(1)

    // Now that both families succeeded cleanly, the combined result IS fresh-cached.
    expect(await find({ addresses: ["8.8.8.8"], ttl: 300 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1", "2606:4700:4700::1111"],
    })
    expect(resolve4Mock).not.toHaveBeenCalled()
    expect(resolve6Mock).not.toHaveBeenCalled()
  })

  it("preserves usable addresses on partial transient failure (AAAA timeout + A ok) without caching IPv4-only", async () => {
    const host = "partial-v6-timeout.univ-paris.fr"
    resolve6Mock.mockImplementationOnce(() =>
      Promise.reject(makeDnsError("ETIMEOUT")),
    )

    // A succeeds with long TTL while AAAA times out transiently: return A for
    // this attempt, but do NOT fresh-cache an incomplete single-family answer.
    expect(await find({ addresses: ["1.1.1.1"], ttl: 300 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1"],
    })

    // Next attempt must query DNS again immediately rather than serving cached IPv4-only.
    resolve6Mock.mockImplementation(() =>
      Promise.resolve([{ address: "2606:4700:4700::1111", ttl: 300 }]),
    )
    expect(await find({ addresses: ["1.1.1.1"], ttl: 300 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1", "2606:4700:4700::1111"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)
    expect(resolve6Mock).toHaveBeenCalledTimes(1)
  })

  it("still fresh-caches genuine IPv6-only hosts when A returns ENODATA", async () => {
    const host = "ipv6-only.univ-paris.fr"
    resolve6Mock.mockImplementation(() =>
      Promise.resolve([{ address: "2606:4700:4700::1111", ttl: 120 }]),
    )

    expect(await find({ code: "ENODATA" }, host)).toEqual({
      took: 0,
      found: ["2606:4700:4700::1111"],
    })

    // Genuine ENODATA on A is not a transient failure, so fresh cache applies.
    expect(await find({ addresses: ["1.1.1.1"], ttl: 120 }, host)).toEqual({
      took: 0,
      found: ["2606:4700:4700::1111"],
    })
    expect(resolve4Mock).not.toHaveBeenCalled()
    expect(resolve6Mock).not.toHaveBeenCalled()
  })

  it("gives definitive NXDOMAIN and address refusals precedence over transient sibling failures and stale fallback", async () => {
    const host = "gone.univ-paris.fr"
    // Seed stale-only cache entry (ttl: 0).
    expect(await find({ addresses: ["1.1.1.1"], ttl: 0 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1"],
    })

    // A returns ENOTFOUND while AAAA times out: must NOT fall back to stale 1.1.1.1.
    resolve6Mock.mockImplementationOnce(() =>
      Promise.reject(makeDnsError("ETIMEOUT")),
    )
    expect((await find({ code: "ENOTFOUND" }, host)).found).toBe("ENOTFOUND")
    expect(lookupSpy).not.toHaveBeenCalled()
    // Stale cache must have been invalidated (next slow query waits full 2_000 ms).
    expect((await find(slow, host)).took).toBe(2_000)

    // Reverse direction: A times out while AAAA returns ENOTFOUND.
    resolve6Mock.mockImplementationOnce(() =>
      Promise.reject(makeDnsError("ENOTFOUND")),
    )
    expect((await find({ code: "ETIMEOUT" }, host)).found).toBe("ENOTFOUND")
    expect(lookupSpy).not.toHaveBeenCalled()
    expect((await find(slow, host)).took).toBe(2_000)

    // Private address alongside transient sibling timeout must also refuse & invalidate.
    resolve6Mock.mockImplementationOnce(() =>
      Promise.resolve([{ address: "fd00::1", ttl: 120 }]),
    )
    expect((await find({ code: "ETIMEOUT" }, host)).found).toBe("private")
    expect((await find(slow, host)).took).toBe(2_000)
  })

  it("prevents an earlier slow in-flight lookup from repopulating cache after a retry invalidates it with ENOTFOUND", async () => {
    const host = "race-retry.univ-paris.fr"

    // Attempt 1 (t=0): slow 2_000ms returning a public IP with 300s TTL.
    // Attempt 2 (t=SLOW_LOOKUP_MS): fast 50ms returning ENOTFOUND.
    expect(
      await find(
        [
          { addresses: ["1.1.1.1"], ttl: 300, after: 2_000 },
          { code: "ENOTFOUND", after: 50 },
        ],
        host,
      ),
    ).toEqual({
      took: SLOW_LOOKUP_MS + 50,
      found: "ENOTFOUND",
    })

    // Attempt 1 already settled at t=2_000 inside find() (which advanced 5_000ms).
    // Cache must NOT have been repopulated by the superseded Attempt 1.
    expect(await find({ addresses: ["8.8.8.8"], ttl: 60 }, host)).toEqual({
      took: 0,
      found: ["8.8.8.8"],
    })
    expect(resolve4Mock).toHaveBeenCalledTimes(1)

    // A fresh lookup started AFTER the invalidation still caches normally.
    expect(await find({ addresses: ["9.9.9.9"], ttl: 60 }, host)).toEqual({
      took: 0,
      found: ["8.8.8.8"],
    })
    expect(resolve4Mock).not.toHaveBeenCalled()
  })

  it("prevents an older in-flight lookup from undoing a newer call's invalidation while still allowing legitimate late refreshes", async () => {
    const host = "race-concurrent.univ-paris.fr"
    // Seed stale-only entry so Call 1 falls back to stale at SLOW_LOOKUP_MS.
    expect(await find({ addresses: ["1.1.1.1"], ttl: 0 }, host)).toEqual({
      took: 0,
      found: ["1.1.1.1"],
    })

    // Queue Call 1's slow lookup (2_000ms, returns 1.1.1.1 with 300s TTL)
    // followed by Call 2's fast refusal (50ms, returns private 10.0.0.8).
    answers = [
      { addresses: ["1.1.1.1"], ttl: 300, after: 2_000 },
      { addresses: ["10.0.0.8"], ttl: 300, after: 50 },
    ]
    const cb1 = jest.fn()
    const cb2 = jest.fn()

    lookupPublicAddress(host, { all: true }, cb1)
    // At SLOW_LOOKUP_MS, Call 1 answers from stale cache while Attempt 1 is still in flight.
    await jest.advanceTimersByTimeAsync(SLOW_LOOKUP_MS)
    expect(cb1).toHaveBeenCalledTimes(1)
    expect(cb1.mock.calls[0][0]).toBeNull()

    // Call 2 runs while Call 1's Attempt 1 is still in flight and invalidates the host.
    lookupPublicAddress(host, { all: true }, cb2)
    await jest.advanceTimersByTimeAsync(100)
    expect(cb2).toHaveBeenCalledTimes(1)
    expect(cb2.mock.calls[0][0]?.reason).toBe("private")

    // Let Call 1's superseded Attempt 1 complete at t=2_000.
    await jest.advanceTimersByTimeAsync(2_000)

    // Cache must remain empty (neither fresh nor stale) so a subsequent slow lookup waits 2_000ms.
    expect(await find(slow, host)).toEqual({
      took: 2_000,
      found: ["1.1.1.1"],
    })
  })
})

describe("libuv threadpool isolation under slow upstream DNS", () => {
  afterEach(() => {
    setPublicLookupResolverForTests(undefined)
    clearPublicLookupCacheForTests()
  })

  it("does not stall gzipFastAsync while slow/black-holed DNS lookups are in flight", async () => {
    const blackHole = dgram.createSocket("udp4")
    let receivedPackets = 0
    let resolveDispatched: (() => void) | undefined
    const dispatched = new Promise<void>((resolve) => {
      resolveDispatched = resolve
    })
    blackHole.on("message", () => {
      receivedPackets++
      if (receivedPackets >= 8) resolveDispatched?.()
    })
    await new Promise<void>((resolve) =>
      blackHole.bind(0, "127.0.0.1", () => resolve()),
    )
    const { port } = blackHole.address()
    const slowResolver = new dns.promises.Resolver({
      timeout: 2_000,
      tries: 1,
    })
    slowResolver.setServers([`127.0.0.1:${port}`])
    setPublicLookupResolverForTests(slowResolver)

    const payload = Buffer.alloc(256 * 1024, "a")
    // Warm up zlib
    await gzipFastAsync(payload)

    const ac = new AbortController()
    let completedLookups = 0
    const pendingLookups = Array.from(
      { length: 8 },
      (_, i) =>
        new Promise<void>((resolve) => {
          lookupPublicAddress(
            `slow-school-${i}.univ.fr`,
            { all: true },
            () => {
              completedLookups++
              resolve()
            },
            ac.signal,
          )
        }),
    )

    try {
      // Wait deterministically until c-ares has dispatched UDP queries.
      await dispatched
      const compressed = await gzipFastAsync(payload)

      expect(compressed.byteLength).toBeGreaterThan(0)
      // All 8 black-holed DNS lookups must still be pending when gzip finishes:
      // if DNS occupied libuv's 4-thread pool, gzip could not complete first.
      expect(completedLookups).toBe(0)
    } finally {
      ac.abort()
      slowResolver.cancel()
      await Promise.all(pendingLookups)
      blackHole.close()
    }
  })
})
