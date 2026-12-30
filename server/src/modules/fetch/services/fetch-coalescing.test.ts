import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from "node:http"
import { AddressInfo } from "node:net"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { FetchService } from "modules/fetch/services/fetch.service"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const makeIcs = (summary: string, uid = "evt-1") =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Test//EN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTART:20260901T080000Z",
    "DTEND:20260901T100000Z",
    `SUMMARY:${summary}`,
    "LOCATION:Room 101",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")

describe("FetchService coalescing and conditional 304", () => {
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  describe("single-flight coalescing and bounded TTL cache", () => {
    const createService = (
      fetcherImpl: (
        url: string,
        context?: { signal?: AbortSignal },
      ) => Promise<FetcherCalendarEvent[]>,
    ) => {
      const strategy = new SchoolStrategy({
        school: "promo-school",
        match: ["promo.example.edu"],
        fetcher: { fetch: fetcherImpl },
      })
      const schoolA = new SchoolStrategy({
        school: "school-a",
        fetcher: { fetch: fetcherImpl },
      })
      const schoolB = new SchoolStrategy({
        school: "school-b",
        fetcher: { fetch: fetcherImpl },
      })
      const service = new FetchService([strategy, schoolA, schoolB])
      service.configureCoalescing({ enabled: true })
      return service
    }

    it("coalesces concurrent identical fetches into one upstream request and returns cloned arrays", async () => {
      let resolveFetch!: (events: FetcherCalendarEvent[]) => void
      const fetcher = jest.fn(
        () =>
          new Promise<FetcherCalendarEvent[]>((resolve) => {
            resolveFetch = resolve
          }),
      )
      const service = createService(fetcher)
      const url = "https://promo.example.edu/l2-info.ics"

      const calls = Array.from({ length: 20 }, () =>
        service.fetchEvents({ url }, "promo-school"),
      )
      expect(fetcher).toHaveBeenCalledTimes(1)

      resolveFetch([
        fetcherCalendarEventFactory.build({ uid: "u1", title: "Algo" }),
      ])
      const results = await Promise.all(calls)

      expect(results).toHaveLength(20)
      for (const events of results) {
        expect(events).toHaveLength(1)
        expect(events[0].title).toBe("Algo")
      }
      // Mutating one caller's array must not affect another caller or the cache.
      results[0].push(fetcherCalendarEventFactory.build({ uid: "extra" }))
      expect(results[1]).toHaveLength(1)
      const fromCache = await service.fetchEvents({ url }, "promo-school")
      expect(fromCache).toHaveLength(1)
      expect(fetcher).toHaveBeenCalledTimes(1)
    })

    it("deep-clones nested event objects and Dates across coalesced callers and cache hits", async () => {
      let resolveFetch!: (events: FetcherCalendarEvent[]) => void
      const fetcher = jest.fn(
        () =>
          new Promise<FetcherCalendarEvent[]>((resolve) => {
            resolveFetch = resolve
          }),
      )
      const service = createService(fetcher)
      const url = "https://promo.example.edu/deep-clone.ics"

      const startMs = new Date("2026-09-01T08:00:00.000Z").getTime()
      const endMs = new Date("2026-09-01T10:00:00.000Z").getTime()

      const p1 = service.fetchEvents({ url }, "promo-school")
      const p2 = service.fetchEvents({ url }, "promo-school")

      resolveFetch([
        fetcherCalendarEventFactory.build({
          uid: "u-deep",
          title: "Algèbre",
          start: new Date(startMs),
          end: new Date(endMs),
          teachers: ["Prof A"],
          tags: [{ name: "CM", color: "#112233", icon: "school" }],
          fields: {
            canceled: false,
            shortDescription: "Salle 101",
            nested: { room: "A1" },
          },
          source: { title: "Raw Algèbre", location: "Old Room" },
        }),
      ])

      const [caller1, caller2] = await Promise.all([p1, p2])

      // Mutate every nested mutable field on caller 1's result.
      caller1[0].title = "MUTATED"
      caller1[0].start.setUTCFullYear(2099)
      caller1[0].end.setTime(0)
      caller1[0].teachers.push("Ghost")
      caller1[0].tags[0].name = "MUTATED"
      caller1[0].fields.canceled = true
      ;(caller1[0].fields.nested as { room: string }).room = "HACKED"
      caller1[0].source!.title = "MUTATED_SRC"

      // Concurrent caller 2 must be completely isolated.
      expect(caller2[0].title).toBe("Algèbre")
      expect(caller2[0].start).toBeInstanceOf(Date)
      expect(caller2[0].start.getTime()).toBe(startMs)
      expect(caller2[0].end).toBeInstanceOf(Date)
      expect(caller2[0].end.getTime()).toBe(endMs)
      expect(caller2[0].teachers).toEqual(["Prof A"])
      expect(caller2[0].tags).toEqual([
        { name: "CM", color: "#112233", icon: "school" },
      ])
      expect(caller2[0].fields).toEqual({
        canceled: false,
        shortDescription: "Salle 101",
        nested: { room: "A1" },
      })
      expect(caller2[0].source).toEqual({
        title: "Raw Algèbre",
        location: "Old Room",
      })

      // Cache hit must also be pristine and isolated from caller 2 mutations.
      caller2[0].fields.canceled = true
      const cached = await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect(cached[0].start).toBeInstanceOf(Date)
      expect(cached[0].start.getTime()).toBe(startMs)
      expect(cached[0].fields.canceled).toBe(false)
      expect((cached[0].fields.nested as { room: string }).room).toBe("A1")
      expect(cached[0].teachers).toEqual(["Prof A"])
      expect(cached[0].tags[0].name).toBe("CM")
      expect(cached[0].source?.title).toBe("Raw Algèbre")
    })

    it("accounts for nested fields and cache key bytes in responseCache byte budget", async () => {
      const largeFieldPayload = "x".repeat(4_000)
      const fetcher = jest.fn(async () => [
        fetcherCalendarEventFactory.build({
          uid: "u1",
          title: "Small",
          description: "",
          location: "",
          fields: { shortDescription: largeFieldPayload },
        }),
      ])
      const service = createService(fetcher)
      // 4_000 chars * 2 bytes = 8_000 bytes in `fields` alone; must exceed 4_096.
      service.configureCoalescing({
        enabled: true,
        maxEntries: 10,
        maxBytes: 4_096,
      })

      const url = "https://promo.example.edu/large-fields.ics"
      await service.fetchEvents({ url }, "promo-school")
      await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(2)

      // A huge cache key (URL) must also count against maxBytes.
      const tinyEventFetcher = jest.fn(async () => [
        fetcherCalendarEventFactory.build({
          uid: "u",
          title: "t",
          description: "",
          location: "",
          fields: {},
        }),
      ])
      const keyService = createService(tinyEventFetcher)
      keyService.configureCoalescing({
        enabled: true,
        maxEntries: 10,
        maxBytes: 1_024,
      })
      const hugeUrl = `https://promo.example.edu/${"a".repeat(600)}.ics`
      await keyService.fetchEvents({ url: hugeUrl }, "promo-school")
      await keyService.fetchEvents({ url: hugeUrl }, "promo-school")
      expect(tinyEventFetcher).toHaveBeenCalledTimes(2)
    })

    it("does not cache or commit validators for degraded reader output", async () => {
      const consoleErrorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {})
      const throwingReader = jest.fn(() => {
        throw new Error("reader exploded")
      })
      const fetcher = jest.fn(
        async (
          _url: string,
          ctx?: {
            conditional?: {
              onResponseValidators?: (v: { etag?: string }) => void
            }
          },
        ) => {
          ctx?.conditional?.onResponseValidators?.({ etag: '"degraded-v1"' })
          return [fetcherCalendarEventFactory.build({ uid: "u1" })]
        },
      )
      const strategy = new SchoolStrategy({
        school: "broken-reader",
        match: ["broken.example.edu"],
        fetcher: { fetch: fetcher },
        reader: throwingReader,
      })
      const service = new FetchService([strategy])
      service.configureCoalescing({ enabled: true })
      service.configureConditionalRequests({ enabled: true })

      const url = "https://broken.example.edu/cal.ics"
      const first = await service.fetchEventsConditional(
        { url },
        "broken-reader",
        {},
        "cal-degraded",
        "v1",
      )
      expect(first.notModified).toBe(false)
      first.commitValidators("v1")

      // Must NOT have stored a validator or populated responseCache.
      expect(
        service.hasValidator("cal-degraded", { url }, "broken-reader"),
      ).toBe(false)
      const second = await service.fetchEventsConditional(
        { url },
        "broken-reader",
        {},
        "cal-degraded",
        "v1",
      )
      expect(second.notModified).toBe(false)
      expect(fetcher).toHaveBeenCalledTimes(2)
      consoleErrorSpy.mockRestore()
    })

    it("separates cache keys by reading strategy", async () => {
      const fetcher = jest.fn(async () => [
        fetcherCalendarEventFactory.build({ uid: "u1" }),
      ])
      const service = createService(fetcher)
      const url = "https://shared.example.org/cal.ics"

      await service.fetchEvents({ url }, "school-a")
      await service.fetchEvents({ url }, "school-b")

      expect(fetcher).toHaveBeenCalledTimes(2)
    })

    it("isolates caller abort while another caller is still waiting, and aborts upstream only when all callers abort", async () => {
      let upstreamSignal: AbortSignal | undefined
      let resolveFetch!: (events: FetcherCalendarEvent[]) => void
      const fetcher = jest.fn(
        (_url: string, ctx?: { signal?: AbortSignal }) => {
          upstreamSignal = ctx?.signal
          return new Promise<FetcherCalendarEvent[]>((resolve, reject) => {
            resolveFetch = resolve
            ctx?.signal?.addEventListener(
              "abort",
              () =>
                reject(
                  (ctx.signal?.reason as Error | undefined) ??
                    new Error("aborted"),
                ),
              { once: true },
            )
          })
        },
      )
      const service = createService(fetcher)
      const url = "https://promo.example.edu/abort-test.ics"

      // Caller A aborts, Caller B stays -> upstream continues for Caller B.
      const acA = new AbortController()
      const acB = new AbortController()
      const reasonA = new Error("caller A cancelled")

      const promiseA = service.fetchEvents({ url }, "promo-school", undefined, {
        signal: acA.signal,
      })
      const promiseB = service.fetchEvents({ url }, "promo-school", undefined, {
        signal: acB.signal,
      })

      expect(fetcher).toHaveBeenCalledTimes(1)
      acA.abort(reasonA)

      await expect(promiseA).rejects.toBe(reasonA)
      expect(upstreamSignal?.aborted).toBe(false)

      resolveFetch([fetcherCalendarEventFactory.build({ uid: "survived" })])
      await expect(promiseB).resolves.toMatchObject([{ uid: "survived" }])

      // Now both Caller C and Caller D abort -> upstream MUST abort, and
      // Caller E arriving next starts a fresh upstream request.
      const url2 = "https://promo.example.edu/abort-all.ics"
      const acC = new AbortController()
      const acD = new AbortController()
      const pC = service.fetchEvents({ url: url2 }, "promo-school", undefined, {
        signal: acC.signal,
      })
      const pD = service.fetchEvents({ url: url2 }, "promo-school", undefined, {
        signal: acD.signal,
      })
      expect(fetcher).toHaveBeenCalledTimes(2)
      const secondUpstreamSignal = upstreamSignal

      acC.abort(new Error("C aborted"))
      await expect(pC).rejects.toThrow("C aborted")
      expect(secondUpstreamSignal?.aborted).toBe(false)

      acD.abort(new Error("D aborted"))
      await expect(pD).rejects.toThrow("D aborted")
      expect(secondUpstreamSignal?.aborted).toBe(true)

      const pE = service.fetchEvents({ url: url2 }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(3)
      resolveFetch([fetcherCalendarEventFactory.build({ uid: "fresh" })])
      await expect(pE).resolves.toMatchObject([{ uid: "fresh" }])
    })

    it("never caches upstream errors", async () => {
      const fetcher = jest
        .fn()
        .mockRejectedValueOnce(new Error("upstream 503"))
        .mockResolvedValueOnce([
          fetcherCalendarEventFactory.build({ uid: "recovered" }),
        ])
      const service = createService(fetcher)
      const url = "https://promo.example.edu/flaky.ics"

      await expect(
        Promise.all([
          service.fetchEvents({ url }, "promo-school"),
          service.fetchEvents({ url }, "promo-school"),
        ]),
      ).rejects.toThrow("upstream 503")
      expect(fetcher).toHaveBeenCalledTimes(1)

      const events = await service.fetchEvents({ url }, "promo-school")
      expect(events).toMatchObject([{ uid: "recovered" }])
      expect(fetcher).toHaveBeenCalledTimes(2)
    })

    it("bypasses cache and coalescing when importEffort or debugObject is provided", async () => {
      const fetcher = jest.fn(async () => [
        fetcherCalendarEventFactory.build({ uid: "u1" }),
      ])
      const service = createService(fetcher)
      const url = "https://promo.example.edu/bypass.ics"

      await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(1)

      // Cached normal call does not hit fetcher.
      await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(1)

      // importEffort bypasses cache.
      await service.fetchEvents({ url }, "promo-school", undefined, {
        importEffort: { endsAt: Date.now() + 10_000, attemptsLeft: 3 },
      })
      expect(fetcher).toHaveBeenCalledTimes(2)

      // debugObject bypasses cache.
      const debug: Record<string, unknown> = {}
      await service.fetchEvents({ url }, "promo-school", debug)
      expect(fetcher).toHaveBeenCalledTimes(3)
      expect(debug.transformedUrl).toBe(url)
    })

    it("expires cached entries after TTL", async () => {
      jest.useFakeTimers({
        doNotFake: ["nextTick", "setImmediate"],
        now: new Date("2026-09-01T12:00:00.000Z"),
      })
      const fetcher = jest.fn(async () => [
        fetcherCalendarEventFactory.build({ uid: "u1" }),
      ])
      const service = createService(fetcher)
      service.configureCoalescing({ enabled: true, ttlMs: 30_000 })
      const url = "https://promo.example.edu/ttl.ics"

      await service.fetchEvents({ url }, "promo-school")
      jest.advanceTimersByTime(29_999)
      await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(1)

      jest.advanceTimersByTime(1)
      await service.fetchEvents({ url }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(2)
    })

    it("evicts least-recently-used entries beyond maxEntries and skips entries larger than maxBytes", async () => {
      const fetcher = jest.fn(async (url: string) => [
        fetcherCalendarEventFactory.build({ uid: url }),
      ])
      const service = createService(fetcher)
      service.configureCoalescing({ enabled: true, maxEntries: 2 })

      const url1 = "https://promo.example.edu/1.ics"
      const url2 = "https://promo.example.edu/2.ics"
      const url3 = "https://promo.example.edu/3.ics"

      await service.fetchEvents({ url: url1 }, "promo-school")
      await service.fetchEvents({ url: url2 }, "promo-school")
      // Touch url1 so url2 becomes LRU.
      await service.fetchEvents({ url: url1 }, "promo-school")
      await service.fetchEvents({ url: url3 }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(3)

      // url1 and url3 stay cached; url2 was evicted.
      await service.fetchEvents({ url: url1 }, "promo-school")
      await service.fetchEvents({ url: url3 }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(3)
      await service.fetchEvents({ url: url2 }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(4)

      // Oversized payload is not retained when maxBytes is tiny.
      service.configureCoalescing({
        enabled: true,
        maxEntries: 10,
        maxBytes: 10,
      })
      await service.fetchEvents({ url: url1 }, "promo-school")
      await service.fetchEvents({ url: url1 }, "promo-school")
      expect(fetcher).toHaveBeenCalledTimes(6)
    })
  })

  describe("upstream conditional 304 (real HTTP)", () => {
    let server: Server
    let port: number
    let handler: (req: IncomingMessage, res: ServerResponse) => void

    beforeAll(async () => {
      server = createServer((req, res) => handler(req, res))
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", () => resolve()),
      )
      port = (server.address() as AddressInfo).port
    })

    afterAll(async () => {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    })

    const createHttpService = () => {
      const strategy = new SchoolStrategy({
        school: "local-http",
        match: ["127.0.0.1"],
        fetcher: new IcalFetcher(),
      })
      const service = new FetchService([strategy])
      service.configureCoalescing({ enabled: false })
      service.configureConditionalRequests({ enabled: true })
      return service
    }

    it("handles 200 -> 304 unchanged -> 200 changed with ETag", async () => {
      let currentEtag = '"v1"'
      let currentBody = makeIcs("Maths v1", "evt-1")
      const seenIfNoneMatch: (string | undefined)[] = []

      handler = (req, res) => {
        const inm = req.headers["if-none-match"]
        seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
        if (inm === currentEtag) {
          res.writeHead(304, { ETag: currentEtag }).end()
          return
        }
        res
          .writeHead(200, {
            "Content-Type": "text/calendar",
            ETag: currentEtag,
          })
          .end(currentBody)
      }

      const service = createHttpService()
      const url = `http://127.0.0.1:${port}/etag.ics`

      // 1. Initial refresh -> 200 OK
      const first = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
        "ver-1",
      )
      expect(first.notModified).toBe(false)
      if (!first.notModified) {
        expect(first.events).toMatchObject([{ title: "Maths v1" }])
      }
      first.commitValidators("ver-1")

      // 2. Unchanged refresh -> 304 Not Modified
      const second = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
        "ver-1",
      )
      expect(second.notModified).toBe(true)
      second.commitValidators("ver-1")

      // 3. Upstream ICS mutates -> 200 OK with new events
      currentEtag = '"v2"'
      currentBody = makeIcs("Maths v2", "evt-1")
      const third = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
        "ver-1",
      )
      expect(third.notModified).toBe(false)
      if (!third.notModified) {
        expect(third.events).toMatchObject([{ title: "Maths v2" }])
      }
      third.commitValidators("ver-2")

      // 4. Subsequent refresh with new ETag -> 304 Not Modified again
      const fourth = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
        "ver-2",
      )
      expect(fourth.notModified).toBe(true)

      expect(seenIfNoneMatch).toEqual([undefined, '"v1"', '"v1"', '"v2"'])
    })

    it("handles Last-Modified / If-Modified-Since when server omits ETag", async () => {
      const lastMod = "Mon, 01 Sep 2026 08:00:00 GMT"
      const seenIfModifiedSince: (string | undefined)[] = []

      handler = (req, res) => {
        const ims = req.headers["if-modified-since"]
        seenIfModifiedSince.push(typeof ims === "string" ? ims : undefined)
        if (ims === lastMod) {
          res.writeHead(304).end()
          return
        }
        res
          .writeHead(200, {
            "Content-Type": "text/calendar",
            "Last-Modified": lastMod,
          })
          .end(makeIcs("Physics"))
      }

      const service = createHttpService()
      const url = `http://127.0.0.1:${port}/last-modified.ics`

      const first = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-lm",
        "ver-1",
      )
      expect(first.notModified).toBe(false)
      first.commitValidators("ver-1")

      const second = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-lm",
        "ver-1",
      )
      expect(second.notModified).toBe(true)
      expect(seenIfModifiedSince).toEqual([undefined, lastMod])
    })

    it("isolates validators per calendarId and never sends uncommitted validators", async () => {
      const etag = '"shared-v1"'
      const seenIfNoneMatch: (string | undefined)[] = []

      handler = (req, res) => {
        const inm = req.headers["if-none-match"]
        seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
        if (inm === etag) {
          res.writeHead(304, { ETag: etag }).end()
          return
        }
        res
          .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
          .end(makeIcs("Shared course"))
      }

      const service = createHttpService()
      const url = `http://127.0.0.1:${port}/shared.ics`

      // Calendar A fetches but does NOT commit (simulating DB write failure).
      const uncommitted = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-A",
        "ver-1",
      )
      expect(uncommitted.notModified).toBe(false)

      // Next refresh of Calendar A must still send no If-None-Match.
      const committed = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-A",
        "ver-1",
      )
      expect(committed.notModified).toBe(false)
      committed.commitValidators("ver-1")

      // Calendar B (same URL, never synced yet) must NOT inherit Calendar A's ETag.
      const calB = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-B",
        "ver-1",
      )
      expect(calB.notModified).toBe(false)

      // New calendar import (no calendarId) or importEffort never gets 304.
      const noId = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        undefined,
      )
      expect(noId.notModified).toBe(false)

      const withEffort = await service.fetchEventsConditional(
        { url },
        "local-http",
        { importEffort: { endsAt: Date.now() + 10_000, attemptsLeft: 3 } },
        "cal-A",
        "ver-1",
      )
      expect(withEffort.notModified).toBe(false)

      expect(seenIfNoneMatch).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ])
    })

    it("invalidates cached validators on version mismatch, missing contentVersion, or bounded TTL expiry", async () => {
      jest.useFakeTimers({
        doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout"],
        now: new Date("2026-09-01T12:00:00.000Z"),
      })
      const etag = '"ttl-v1"'
      const seenIfNoneMatch: (string | undefined)[] = []

      handler = (req, res) => {
        const inm = req.headers["if-none-match"]
        seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
        if (inm === etag) {
          res.writeHead(304, { ETag: etag }).end()
          return
        }
        res
          .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
          .end(makeIcs("TTL Course"))
      }

      const service = createHttpService()
      service.configureConditionalRequests({
        enabled: true,
        ttlMs: 6 * 60 * 60 * 1000,
      })
      const url = `http://127.0.0.1:${port}/versioned.ics`

      // 1. Initial 200 bound to ver-1
      const first = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-ver",
        null,
      )
      expect(first.notModified).toBe(false)
      first.commitValidators("ver-1")

      // 2. Matching version -> 304 (even near 6h boundary)
      jest.advanceTimersByTime(5 * 60 * 60 * 1000 + 59 * 60 * 1000)
      const second = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-ver",
        "ver-1",
      )
      expect(second.notModified).toBe(true)
      second.commitValidators("ver-1")

      // 3. Past original 6h TTL -> 304 must NOT have extended TTL; fetches unconditionally
      jest.advanceTimersByTime(2 * 60 * 1000)
      const third = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-ver",
        "ver-1",
      )
      expect(third.notModified).toBe(false)
      third.commitValidators("ver-1")

      // 4. Another worker updated DB -> contentVersion changed to ver-2 -> unconditional fetch
      const fourth = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-ver",
        "ver-2",
      )
      expect(fourth.notModified).toBe(false)
      fourth.commitValidators("ver-2")

      // 5. Missing content (null) -> invalidates and fetches unconditionally
      const fifth = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-ver",
        null,
      )
      expect(fifth.notModified).toBe(false)

      expect(seenIfNoneMatch).toEqual([
        undefined,
        '"ttl-v1"',
        undefined,
        undefined,
        undefined,
      ])
    })

    it("merges partial 304 validator headers instead of wiping out previously saved validators", async () => {
      const etag1 = '"etag-1"'
      const lm1 = "Mon, 01 Sep 2026 08:00:00 GMT"
      const lm2 = "Tue, 02 Sep 2026 08:00:00 GMT"
      const etag2 = '"etag-2"'
      let callIndex = 0
      const seenHeaders: Array<{ inm?: string; ims?: string }> = []

      handler = (req, res) => {
        callIndex++
        seenHeaders.push({
          inm:
            typeof req.headers["if-none-match"] === "string"
              ? req.headers["if-none-match"]
              : undefined,
          ims:
            typeof req.headers["if-modified-since"] === "string"
              ? req.headers["if-modified-since"]
              : undefined,
        })
        if (callIndex === 1) {
          res
            .writeHead(200, {
              "Content-Type": "text/calendar",
              ETag: etag1,
              "Last-Modified": lm1,
            })
            .end(makeIcs("Partial 304"))
          return
        }
        if (callIndex === 2) {
          // 304 sends updated Last-Modified WITHOUT ETag
          res.writeHead(304, { "Last-Modified": lm2 }).end()
          return
        }
        if (callIndex === 3) {
          // 304 sends updated ETag WITHOUT Last-Modified
          res.writeHead(304, { ETag: etag2 }).end()
          return
        }
        res.writeHead(304).end()
      }

      const service = createHttpService()
      const url = `http://127.0.0.1:${port}/partial-304.ics`

      const r1 = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-merge",
        "ver-1",
      )
      expect(r1.notModified).toBe(false)
      r1.commitValidators("ver-1")

      const r2 = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-merge",
        "ver-1",
      )
      expect(r2.notModified).toBe(true)
      r2.commitValidators("ver-1")

      const r3 = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-merge",
        "ver-1",
      )
      expect(r3.notModified).toBe(true)
      r3.commitValidators("ver-1")

      const r4 = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-merge",
        "ver-1",
      )
      expect(r4.notModified).toBe(true)

      expect(seenHeaders).toEqual([
        { inm: undefined, ims: undefined },
        { inm: etag1, ims: lm1 },
        { inm: etag1, ims: lm2 },
        { inm: etag2, ims: lm2 },
      ])
    })

    it("does not cache or forward conditional validators across redirects to a different effective URL", async () => {
      const targetRequests: Array<{ url: string; inm?: string; ims?: string }> =
        []
      let shouldRedirect = false

      handler = (req, res) => {
        if (req.url === "/always-redirects.ics") {
          res.writeHead(302, { Location: "/target-a.ics" }).end()
          return
        }
        if (req.url === "/target-a.ics") {
          targetRequests.push({
            url: req.url,
            inm:
              typeof req.headers["if-none-match"] === "string"
                ? req.headers["if-none-match"]
                : undefined,
            ims:
              typeof req.headers["if-modified-since"] === "string"
                ? req.headers["if-modified-since"]
                : undefined,
          })
          res
            .writeHead(200, {
              "Content-Type": "text/calendar",
              ETag: '"target-a-v1"',
            })
            .end(makeIcs("Redirected A"))
          return
        }

        if (req.url === "/starts-direct.ics") {
          if (shouldRedirect) {
            res.writeHead(302, { Location: "/target-b.ics" }).end()
            return
          }
          res
            .writeHead(200, {
              "Content-Type": "text/calendar",
              ETag: '"direct-v1"',
              "Last-Modified": "Mon, 01 Sep 2026 08:00:00 GMT",
            })
            .end(makeIcs("Direct v1"))
          return
        }
        if (req.url === "/target-b.ics") {
          targetRequests.push({
            url: req.url,
            inm:
              typeof req.headers["if-none-match"] === "string"
                ? req.headers["if-none-match"]
                : undefined,
            ims:
              typeof req.headers["if-modified-since"] === "string"
                ? req.headers["if-modified-since"]
                : undefined,
          })
          // Would wrongly return 304 if If-None-Match were forwarded!
          if (req.headers["if-none-match"] === '"direct-v1"') {
            res.writeHead(304, { ETag: '"direct-v1"' }).end()
            return
          }
          res
            .writeHead(200, {
              "Content-Type": "text/calendar",
              ETag: '"target-b-v1"',
            })
            .end(makeIcs("Redirected B"))
          return
        }
        res.writeHead(404).end()
      }

      const service = createHttpService()

      // Case 1: URL always redirects -> validators from redirect target are not cached.
      const redirectedUrl = `http://127.0.0.1:${port}/always-redirects.ics`
      const a1 = await service.fetchEventsConditional(
        { url: redirectedUrl },
        "local-http",
        {},
        "cal-redir-1",
        "ver-1",
      )
      expect(a1.notModified).toBe(false)
      a1.commitValidators("ver-1")
      expect(
        service.hasValidator(
          "cal-redir-1",
          { url: redirectedUrl },
          "local-http",
        ),
      ).toBe(false)

      const a2 = await service.fetchEventsConditional(
        { url: redirectedUrl },
        "local-http",
        {},
        "cal-redir-1",
        "ver-1",
      )
      expect(a2.notModified).toBe(false)

      // Case 2: URL was initially direct (cached ETag), then starts redirecting.
      // Conditional headers must be stripped on redirect and stale validator cleared.
      const directUrl = `http://127.0.0.1:${port}/starts-direct.ics`
      const b1 = await service.fetchEventsConditional(
        { url: directUrl },
        "local-http",
        {},
        "cal-redir-2",
        "ver-1",
      )
      expect(b1.notModified).toBe(false)
      b1.commitValidators("ver-1")
      expect(
        service.hasValidator("cal-redir-2", { url: directUrl }, "local-http"),
      ).toBe(true)

      shouldRedirect = true
      const b2 = await service.fetchEventsConditional(
        { url: directUrl },
        "local-http",
        {},
        "cal-redir-2",
        "ver-1",
      )
      expect(b2.notModified).toBe(false)
      if (!b2.notModified) {
        expect(b2.events).toMatchObject([{ title: "Redirected B" }])
      }
      b2.commitValidators("ver-2")
      expect(
        service.hasValidator("cal-redir-2", { url: directUrl }, "local-http"),
      ).toBe(false)

      expect(targetRequests).toEqual([
        { url: "/target-a.ics", inm: undefined, ims: undefined },
        { url: "/target-a.ics", inm: undefined, ims: undefined },
        { url: "/target-b.ics", inm: undefined, ims: undefined },
      ])
    })
  })
})
