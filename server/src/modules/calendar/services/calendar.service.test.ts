import { gunzipSync } from "node:zlib"
import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarModule } from "modules/calendar/calendar.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarService } from "modules/calendar/services/calendar.service"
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

  describe("findCalendarsForPublicSerialized batch cache", () => {
    type BatchCacheInspect = {
      size: number
      bytes: number
      clear: () => void
      store: Map<string, { value: Buffer; bytes: number }>
    }

    const batchCache = () =>
      (service as unknown as { batchResponseCache: BatchCacheInspect })
        .batchResponseCache

    beforeEach(() => {
      batchCache().clear()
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
        const result = await service.findCalendarsForPublicSerialized(tokens, {
          withStatuses: true,
          wantsGzip: true,
        })
        expect(result.gzipped).toBe(true)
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
              wantsGzip: true,
            },
          )
          expect(cached.body).toBe(result.body)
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
        wantsGzip: false,
      })

      expect(result.gzipped).toBe(false)
      expect(result.body.byteLength).toBeGreaterThan(12 * 1024 * 1024)
      expect(batchCache().size).toBe(0)
      expect(batchCache().bytes).toBe(0)
    })
  })
})
