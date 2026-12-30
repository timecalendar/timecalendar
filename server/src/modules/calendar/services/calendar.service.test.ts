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
})
