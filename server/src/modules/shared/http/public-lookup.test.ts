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
})

describe("libuv threadpool isolation under slow upstream DNS", () => {
  afterEach(() => {
    setPublicLookupResolverForTests(undefined)
    clearPublicLookupCacheForTests()
  })

  it("does not stall gzipFastAsync while slow/black-holed DNS lookups are in flight", async () => {
    const blackHole = dgram.createSocket("udp4")
    await new Promise<void>((resolve) =>
      blackHole.bind(0, "127.0.0.1", () => resolve()),
    )
    const { port } = blackHole.address()
    const slowResolver = new dns.promises.Resolver({ timeout: 400, tries: 1 })
    slowResolver.setServers([`127.0.0.1:${port}`])
    setPublicLookupResolverForTests(slowResolver)

    const payload = Buffer.alloc(256 * 1024, "a")
    // Warm up zlib
    await gzipFastAsync(payload)

    const ac = new AbortController()
    const pendingLookups = Array.from(
      { length: 8 },
      (_, i) =>
        new Promise<void>((resolve) => {
          lookupPublicAddress(
            `slow-school-${i}.univ.fr`,
            { all: true },
            () => resolve(),
            ac.signal,
          )
        }),
    )

    try {
      // Give c-ares a tick to dispatch all 8 UDP queries (16 A+AAAA packets).
      await new Promise((resolve) => setTimeout(resolve, 15))
      const started = performance.now()
      const compressed = await gzipFastAsync(payload)
      const elapsedMs = performance.now() - started

      expect(compressed.byteLength).toBeGreaterThan(0)
      // Must stay well below the 400 ms DNS timeout (no libuv threadpool block).
      expect(elapsedMs).toBeLessThan(100)
    } finally {
      ac.abort()
      await Promise.all(pendingLookups)
      blackHole.close()
    }
  })
})
