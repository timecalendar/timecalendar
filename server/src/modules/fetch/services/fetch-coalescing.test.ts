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
      )
      expect(first.notModified).toBe(false)
      if (!first.notModified) {
        expect(first.events).toMatchObject([{ title: "Maths v1" }])
      }
      first.commitValidators()

      // 2. Unchanged refresh -> 304 Not Modified
      const second = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
      )
      expect(second.notModified).toBe(true)
      second.commitValidators()

      // 3. Upstream ICS mutates -> 200 OK with new events
      currentEtag = '"v2"'
      currentBody = makeIcs("Maths v2", "evt-1")
      const third = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
      )
      expect(third.notModified).toBe(false)
      if (!third.notModified) {
        expect(third.events).toMatchObject([{ title: "Maths v2" }])
      }
      third.commitValidators()

      // 4. Subsequent refresh with new ETag -> 304 Not Modified again
      const fourth = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-1",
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
      )
      expect(first.notModified).toBe(false)
      first.commitValidators()

      const second = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-lm",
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
      )
      expect(uncommitted.notModified).toBe(false)

      // Next refresh of Calendar A must still send no If-None-Match.
      const committed = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-A",
      )
      expect(committed.notModified).toBe(false)
      committed.commitValidators()

      // Calendar B (same URL, never synced yet) must NOT inherit Calendar A's ETag.
      const calB = await service.fetchEventsConditional(
        { url },
        "local-http",
        {},
        "cal-B",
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
  })
})
