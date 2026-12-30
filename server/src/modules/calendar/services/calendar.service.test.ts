import {
  brotliDecompressSync,
  crc32,
  gunzipSync,
  inflateRawSync,
} from "node:zlib"
import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarModule } from "modules/calendar/calendar.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import {
  CalendarRepository,
  CalendarSyncMetadataRow,
} from "modules/calendar/repositories/calendar.repository"
import {
  CalendarService,
  mapWithBoundedConcurrency,
} from "modules/calendar/services/calendar.service"
import * as gzipConcat from "modules/shared/http/gzip-concat"
import type { DeflatePart } from "modules/shared/http/gzip-concat"
import createTestApp from "test-utils/create-test-app"

describe("CalendarService", () => {
  let app: NestExpressApplication
  let service: CalendarService

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarModule] })
    service = app.get(CalendarService)
  })

  describe("findCalendarByToken", () => {
    it("finds a school calendar by token", async () => {
      const calendar = await calendarFactory().school().create()

      const result = await service.findCalendarByToken(calendar.token)

      expect(result.token).toBe(calendar.token)
      expect(result.schoolName).toBe("My Gaming Academia")
      expect(result.name).toBe("My Calendar")
    })

    it("finds a calendar by token", async () => {
      const calendar = await calendarFactory().create()

      const result = await service.findCalendarByToken(calendar.token)

      expect(result.token).toBe(calendar.token)
      expect(result.schoolName).toBe("My School")
      expect(result.name).toBe("My Calendar")
    })
  })

  describe("calendarsForPublic", () => {
    it("returns multiple calendars", async () => {
      const event = calendarEventFactory.build()
      const created = [
        await calendarFactory().school().create(),
        await calendarFactory()
          .transient({ events: [event] })
          .create(),
      ]

      const calendars = await service.findCalendarsForPublic(
        created.map((calendar) => calendar.token),
      )

      expect(calendars.length).toBe(2)
      const [{ calendar, events }] = calendars
      expect(calendar.id).toBe(created[1].id)
      expect(calendar.name).toBe(created[1].name)
      expect(events.length).toBe(1)
      expect(events[0].uid).toBe(event.uid)
    })
  })

  describe("findCalendarsForPublicSerialized", () => {
    it("assembles single-member RFC 1952 gzip, Brotli-4, and identity fallback across cache hits", async () => {
      const calA = await calendarFactory()
        .transient({
          events: [
            calendarEventFactory.build({
              uid: "utf8-1",
              title: "Algèbre linéaire 🎓📅",
              description: "Œuvre naïve à l'Université d'Orléans",
            }),
          ],
        })
        .create({ name: "Emploi du temps Étoile" })
      const calB = await calendarFactory()
        .transient({
          events: [
            calendarEventFactory.build({
              uid: "utf8-2",
              title: "Réseaux & Protocoles 🚀",
            }),
          ],
        })
        .create({ name: "Master Info" })

      // Warm calA and calB individually into calendarJsonCache
      await service.findCalendarsForPublicSerialized([calA.token], {
        encoding: "gzip",
        withStatuses: true,
      })
      await service.findCalendarsForPublicSerialized([calB.token], {
        encoding: "gzip",
        withStatuses: true,
      })

      // New batch combination hits calendarJsonCache and misses batchResponseCache
      const gzipped = await service.findCalendarsForPublicSerialized(
        [calA.token, calB.token],
        { encoding: "gzip", withStatuses: true },
      )
      const brotli = await service.findCalendarsForPublicSerialized(
        [calA.token, calB.token],
        { encoding: "br", withStatuses: true },
      )
      const identity = await service.findCalendarsForPublicSerialized(
        [calA.token, calB.token],
        { encoding: "identity", withStatuses: true },
      )

      expect(gzipped.encoding).toBe("gzip")
      expect(brotli.encoding).toBe("br")
      expect(identity.encoding).toBe("identity")

      // Single-member RFC 1952 gzip verification
      expect(gunzipSync(gzipped.body)).toEqual(identity.body)
      expect(inflateRawSync(gzipped.body.subarray(10, -8))).toEqual(
        identity.body,
      )
      expect(gzipped.body.readUInt32LE(gzipped.body.byteLength - 8)).toBe(
        crc32(identity.body),
      )
      expect(gzipped.body.readUInt32LE(gzipped.body.byteLength - 4)).toBe(
        identity.body.byteLength >>> 0,
      )

      // Brotli byte-for-byte parity
      expect(brotliDecompressSync(brotli.body)).toEqual(identity.body)

      // Every cached response buffer must own an exact-sized ArrayBuffer (no slab retention).
      for (const buf of [gzipped.body, brotli.body, identity.body]) {
        expect(buf.byteOffset).toBe(0)
        expect(buf.buffer.byteLength).toBe(buf.byteLength)
      }

      const parsed = JSON.parse(identity.body.toString("utf8"))
      expect(parsed.calendars).toHaveLength(2)
      expect(parsed.statuses).toEqual([
        { token: calA.token, status: "found" },
        { token: calB.token, status: "found" },
      ])
    })

    it("handles empty responses and bare v3 arrays across all encodings", async () => {
      const emptyV3 = await service.findCalendarsForPublicSerialized([], {
        encoding: "gzip",
        withStatuses: false,
      })
      expect(gunzipSync(emptyV3.body).toString("utf8")).toBe("[]")
      expect(
        inflateRawSync(emptyV3.body.subarray(10, -8)).toString("utf8"),
      ).toBe("[]")

      const emptyV1Br = await service.findCalendarsForPublicSerialized([], {
        encoding: "br",
        withStatuses: true,
      })
      expect(brotliDecompressSync(emptyV1Br.body).toString("utf8")).toBe(
        '{"calendars":[],"statuses":[]}',
      )

      const cal = await calendarFactory()
        .transient({ events: [calendarEventFactory.build({ uid: "v3-1" })] })
        .create()
      const legacyOpt = await service.findCalendarsForPublicSerialized(
        [cal.token],
        { wantsGzip: true, withStatuses: false },
      )
      expect(legacyOpt.encoding).toBe("gzip")
      const bare = JSON.parse(gunzipSync(legacyOpt.body).toString("utf8"))
      expect(Array.isArray(bare)).toBe(true)
      expect(bare).toHaveLength(1)
    })
  })

  describe("findCalendarsForPublicSerialized cache memory bounds", () => {
    type CalendarCacheInspect = {
      size: number
      bytes: number
      clear: () => void
      store: Map<
        string,
        { value: { fingerprint: string; part: DeflatePart }; bytes: number }
      >
    }

    type BatchCacheInspect = {
      size: number
      bytes: number
      clear: () => void
      store: Map<string, { value: Buffer; bytes: number }>
    }

    const calendarCache = () =>
      (service as unknown as { calendarJsonCache: CalendarCacheInspect })
        .calendarJsonCache

    const batchCache = () =>
      (service as unknown as { batchResponseCache: BatchCacheInspect })
        .batchResponseCache

    beforeEach(() => {
      calendarCache().clear()
      batchCache().clear()
    })

    it("right-sizes cached compressed buffers so 2,048 small calendars stay strictly within the byte budget", async () => {
      const repository = app.get(CalendarRepository)
      const count = 2_048
      const now = new Date("2026-09-01T08:00:00.000Z")
      const metadata: CalendarSyncMetadataRow[] = Array.from(
        { length: count },
        (_, i) => ({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          token: `tok-${i}`,
          name: `Cal ${i}`,
          url: `https://example.edu/cal-${i}.ics`,
          schoolName: "Test School",
          schoolId: null,
          schoolCode: null,
          schoolEntityName: null,
          lastUpdatedAt: now,
          lastAccessedAt: now,
          syncPlannedAt: now,
          createdAt: now,
          updatedAt: now,
          calCtid: `(0,${i + 1})`,
          contentCtid: `(0,${i + 1})`,
          contentXmin: "100",
          subjectCtid: null,
          subjectXmin: null,
        }),
      )

      const rawSpy = jest
        .spyOn(repository, "findRawContentAndSubjectsByIds")
        .mockImplementation(async (ids) =>
          ids.map((calendarId) => ({
            calendarId,
            events: [
              {
                uid: `ev-${calendarId}`,
                title: "Math",
                startsAt: "2026-09-01T08:00:00.000Z",
                endsAt: "2026-09-01T10:00:00.000Z",
              },
            ],
            subjects: [],
          })),
        )

      try {
        // Load all 2,048 calendars in chunks to populate the full calendarJsonCache.
        const chunkSize = 128
        for (let offset = 0; offset < count; offset += chunkSize) {
          const slice = metadata.slice(offset, offset + chunkSize)
          const tokens = slice.map((r) => r.token)
          await service.findCalendarsForPublicSerialized(tokens, {
            preloadedMetadata: slice,
            encoding: "gzip",
            withStatuses: false,
          })
        }

        // Also cache a small br, gzip, and identity batch entry.
        const single = [metadata[0]]
        for (const encoding of ["gzip", "br", "identity"] as const) {
          await service.findCalendarsForPublicSerialized([single[0].token], {
            preloadedMetadata: single,
            encoding,
            withStatuses: false,
          })
        }
      } finally {
        rawSpy.mockRestore()
      }

      const calCache = calendarCache()
      expect(calCache.size).toBe(count)

      let totalBackingBytes = 0
      let totalPayloadBytes = 0
      for (const { value } of calCache.store.values()) {
        const buf = value.part.rawDeflate
        // Each compressed Buffer must own an exact-sized ArrayBuffer (not a 16 KiB zlib slab).
        expect(buf.byteOffset).toBe(0)
        expect(buf.buffer.byteLength).toBe(buf.byteLength)
        totalBackingBytes += buf.buffer.byteLength
        totalPayloadBytes += buf.byteLength
      }

      expect(totalBackingBytes).toBe(totalPayloadBytes)
      // Charged LRU bytes include key, fingerprint, and entry metadata overhead on top of payload bytes.
      expect(calCache.bytes).toBeGreaterThan(totalBackingBytes)
      expect(calCache.bytes).toBeLessThanOrEqual(24 * 1024 * 1024)
      // Without right-sizing, 2,048 x 16 KiB zlib slabs would retain 32 MiB.
      expect(totalBackingBytes).toBeLessThan(2 * 1024 * 1024)

      for (const { value: buf } of batchCache().store.values()) {
        expect(buf.byteOffset).toBe(0)
        expect(buf.buffer.byteLength).toBe(buf.byteLength)
      }
    })

    it("hashes batch cache keys and bounds memory accounting for large compressible status responses", async () => {
      const calendar = await calendarFactory()
        .transient({ events: [calendarEventFactory.build()] })
        .create()

      const batches = 12
      const padding = "x".repeat(120)
      let totalBodyBytes = 0
      const bodies: Buffer[] = []

      for (let b = 0; b < batches; b++) {
        // Hundreds of distinct long tokens produce >100 KB of highly
        // compressible JSON statuses per batch.
        const tokens = [
          calendar.token,
          ...Array.from(
            { length: 700 },
            (_, i) => `missing-batch-${b}-token-${i}-${padding}`,
          ),
        ]
        const encoding = b % 2 === 0 ? "gzip" : "br"
        const result = await service.findCalendarsForPublicSerialized(tokens, {
          withStatuses: true,
          encoding,
        })
        expect(result.encoding).toBe(encoding)
        expect(result.body.byteOffset).toBe(0)
        expect(result.body.buffer.byteLength).toBe(result.body.byteLength)
        totalBodyBytes += result.body.byteLength
        bodies.push(result.body)

        if (b === 0) {
          const decoded = JSON.parse(gunzipSync(result.body).toString("utf8"))
          expect(decoded.calendars).toHaveLength(1)
          expect(decoded.statuses).toHaveLength(701)
          // Repeating the exact same batch hits the cache and returns the same Buffer.
          const cached = await service.findCalendarsForPublicSerialized(
            tokens,
            {
              withStatuses: true,
              encoding: "gzip",
            },
          )
          expect(cached.body).toBe(result.body)
        } else if (b === 1) {
          const decoded = JSON.parse(
            brotliDecompressSync(result.body).toString("utf8"),
          )
          expect(decoded.calendars).toHaveLength(1)
          expect(decoded.statuses).toHaveLength(701)
        }
      }

      const cache = batchCache()
      expect(cache.size).toBe(batches)
      const keys = [...cache.store.keys()]
      for (const key of keys) {
        // Fixed 64-char SHA-256 hex digest, never the raw serialized statuses string.
        expect(key).toMatch(/^[0-9a-f]{64}$/)
      }
      // Byte accounting includes retained key + entry overhead on top of body bytes.
      expect(cache.bytes).toBeGreaterThan(totalBodyBytes)
      expect(cache.bytes).toBeLessThanOrEqual(12 * 1024 * 1024)
      expect(bodies.every((buf) => buf.byteLength > 0)).toBe(true)
    })

    it("skips caching entries whose body plus key/entry overhead exceed the 12 MB ceiling", async () => {
      // Raw response with ~12.5 MB of unique NOT_FOUND status tokens exceeds the ceiling.
      const hugePadding = "z".repeat(250)
      const tokens = Array.from(
        { length: 45_000 },
        (_, i) => `oversized-${i}-${hugePadding}`,
      )

      const result = await service.findCalendarsForPublicSerialized(tokens, {
        withStatuses: true,
        encoding: "identity",
      })

      expect(result.encoding).toBe("identity")
      expect(result.body.byteLength).toBeGreaterThan(12 * 1024 * 1024)
      expect(batchCache().size).toBe(0)
      expect(batchCache().bytes).toBe(0)
    })

    it("bounds cold-cache deflation concurrency to at most 8 while preserving chunk order", async () => {
      // Direct helper check with out-of-order completion timing.
      const inputs = Array.from({ length: 40 }, (_, i) => i)
      let helperInFlight = 0
      let helperPeak = 0
      const mapped = await mapWithBoundedConcurrency(inputs, 8, async (n) => {
        helperInFlight++
        helperPeak = Math.max(helperPeak, helperInFlight)
        await new Promise((resolve) => setTimeout(resolve, (8 - (n % 8)) * 2))
        helperInFlight--
        return `item-${n}`
      })
      expect(helperPeak).toBeGreaterThan(1)
      expect(helperPeak).toBeLessThanOrEqual(8)
      expect(mapped).toEqual(inputs.map((n) => `item-${n}`))

      // End-to-end CalendarService cold-miss batch check.
      const repository = app.get(CalendarRepository)
      const count = 48
      const now = new Date("2026-09-01T08:00:00.000Z")
      const metadata: CalendarSyncMetadataRow[] = Array.from(
        { length: count },
        (_, i) => ({
          id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`,
          token: `burst-tok-${i}`,
          name: `Burst Cal ${i}`,
          url: `https://example.edu/burst-${i}.ics`,
          schoolName: "Test School",
          schoolId: null,
          schoolCode: null,
          schoolEntityName: null,
          lastUpdatedAt: now,
          lastAccessedAt: now,
          syncPlannedAt: now,
          createdAt: now,
          updatedAt: now,
          calCtid: `(0,${i + 1})`,
          contentCtid: `(0,${i + 1})`,
          contentXmin: "200",
          subjectCtid: null,
          subjectXmin: null,
        }),
      )

      const rawSpy = jest
        .spyOn(repository, "findRawContentAndSubjectsByIds")
        .mockImplementation(async (ids) =>
          ids.map((calendarId) => ({
            calendarId,
            events: [
              {
                uid: `ev-${calendarId}`,
                title: `Course ${calendarId}`,
                startsAt: "2026-09-01T08:00:00.000Z",
                endsAt: "2026-09-01T10:00:00.000Z",
              },
            ],
            subjects: [],
          })),
        )

      const realDeflate = gzipConcat.deflateRawSyncFlushAsync
      let inFlight = 0
      let peakInFlight = 0
      const deflateSpy = jest
        .spyOn(gzipConcat, "deflateRawSyncFlushAsync")
        .mockImplementation(async (input) => {
          inFlight++
          peakInFlight = Math.max(peakInFlight, inFlight)
          try {
            return await realDeflate(input)
          } finally {
            inFlight--
          }
        })

      try {
        const result = await service.findCalendarsForPublicSerialized(
          metadata.map((r) => r.token),
          {
            preloadedMetadata: metadata,
            encoding: "gzip",
            withStatuses: false,
          },
        )
        const decoded = JSON.parse(
          gunzipSync(result.body).toString("utf8"),
        ) as Array<{ calendar: { token: string } }>
        expect(decoded.map((c) => c.calendar.token)).toEqual(
          metadata.map((r) => r.token),
        )
        expect(peakInFlight).toBeGreaterThan(1)
        expect(peakInFlight).toBeLessThanOrEqual(8)
      } finally {
        deflateSpy.mockRestore()
        rawSpy.mockRestore()
      }
    })
  })
})
