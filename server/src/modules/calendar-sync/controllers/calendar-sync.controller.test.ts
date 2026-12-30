import type { AddressInfo } from "node:net"
import meter from "config/observability/meter"
import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { FetchService } from "modules/fetch/services/fetch.service"
import { schoolFactory } from "modules/school/factories/school.factory"
import createTestApp from "test-utils/create-test-app"
import { assertChanges } from "test-utils/typeorm/assert-changes"
import { DataSource } from "typeorm"

describe("CalendarSyncController", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  const events: FetcherCalendarEvent[] = [fetcherCalendarEventFactory.build()]
  // This suite is about the HTTP surface, not the fetch layer: the interval is
  // stubbed here and resolved for real in the service suites.
  const mockFetchService = {
    fetchEvents: jest.fn(async () => events),
    getMinSyncIntervalMinutes: jest.fn(() => DEFAULT_MIN_SYNC_INTERVAL_MINUTES),
  }

  const recordDuration = jest.fn()

  beforeAll(async () => {
    const { createHistogram } = meter
    jest
      .spyOn(meter, "createHistogram")
      .mockImplementation((name, options) =>
        name === "calendar_import_duration_seconds"
          ? { record: recordDuration }
          : createHistogram.call(meter, name, options),
      )
    app = await createTestApp(
      { imports: [CalendarSyncModule] },
      { overrides: [{ provide: FetchService, useValue: mockFetchService }] },
    )
    dataSource = app.get(DataSource)
  })

  describe("POST /calendars", () => {
    it("tells why a link gives no calendar, beside the fields of before", async () => {
      mockFetchService.fetchEvents.mockClear()
      const { body } = await request(app)
        .post("/calendars")
        .send({
          url: "https://ade.example.fr/portal/?encryptedUrl=invented",
          schoolName: "My school",
          firstFailure: "a_reason_of_a_later_app",
        })
        .expect(400)
      expect(body).toEqual({
        statusCode: 400,
        message: "Unsupported calendar URL",
        error: "Bad Request",
        importFailure: {
          reason: "ade_page_new",
          software: "ade_new",
          linkPage: "https://ade.example.fr/portal/?encryptedUrl=invented",
        },
      })
      expect(mockFetchService.fetchEvents).not.toHaveBeenCalled()
    })

    it.each([
      ["null", null],
      [
        "credentials",
        { auth: { username: "calendar-user", password: "calendar-password" } },
      ],
    ])("accepts %s customData and discards it", async (_label, customData) => {
      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          schoolName: "My school",
          customData,
        })
        .expect(201)

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar.customData).toBeNull()
      expect(mockFetchService.fetchEvents).toHaveBeenCalledWith(
        { url: calendar.url },
        null,
        undefined,
        expect.any(Object),
      )
    })

    it("creates a calendar", async () => {
      const { body } = await assertChanges(
        dataSource,
        [
          [Calendar, 1],
          [CalendarContent, 1],
        ],
        () =>
          request(app)
            .post("/calendars")
            .send({
              url: "https://www.google.com/calendar/ical/",
              schoolName: "My school",
              name: "My Calendar",
            })
            .expect(201),
      )

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar).toBeDefined()
      expect(body.token).toBe(calendar.token)
      expect(calendar.url).toBe("https://www.google.com/calendar/ical/")
      expect(calendar.schoolName).toBe("My school")
      expect(calendar.name).toBe("My Calendar")
    })

    it("creates a calendar with a school id", async () => {
      const school = await schoolFactory().create()

      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          schoolId: school.id,
          name: "My Calendar",
        })
        .expect(201)

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar.schoolId).toBe(school.id)
      expect(calendar.name).toBe("My Calendar")
    })

    it("creates a calendar without a school when the school name is empty", async () => {
      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          schoolName: "",
          name: "My Calendar",
        })
        .expect(201)

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar.schoolId).toBeNull()
      expect(calendar.schoolName).toBe("")
    })

    it("creates a calendar without a name and stores an empty one", async () => {
      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          schoolName: "My school",
        })
        .expect(201)

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar.name).toBe("")
    })

    it("stores a name of exactly 100 characters trimmed", async () => {
      const name = "a".repeat(100)

      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          schoolName: "My school",
          name: `  ${name}  `,
        })
        .expect(201)

      const [calendar] = await dataSource.getRepository(Calendar).find()
      expect(calendar.name).toBe(name)
    })

    it("rejects a name longer than 100 characters once trimmed", async () => {
      await assertChanges(dataSource, [[Calendar, 0]], () =>
        request(app)
          .post("/calendars")
          .send({
            url: "https://www.google.com/calendar/ical/",
            schoolName: "My school",
            name: `  ${"a".repeat(101)}  `,
          })
          .expect(400),
      )
    })

    it("fails when there is no school id or name", async () => {
      await request(app)
        .post("/calendars")
        .send({
          url: "https://www.google.com/calendar/ical/",
          name: "My Calendar",
        })
        .expect(400)
    })
  })

  describe("the duration of an import", () => {
    const LINK = "https://www.google.com/calendar/ical/"
    const send = (body: object) => request(app).post("/calendars").send(body)
    const expectRecorded = async (outcome: string) => {
      // The answer is read a moment before the connection of the server ends.
      while (recordDuration.mock.calls.length === 0)
        await new Promise((resolve) => setTimeout(resolve, 5))
      expect(recordDuration.mock.calls).toEqual([
        [expect.any(Number), { outcome }],
      ])
      return recordDuration.mock.calls[0][0] as number
    }

    beforeEach(() => recordDuration.mockClear())

    it("is recorded in seconds, with no more than the outcome", async () => {
      mockFetchService.fetchEvents.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
        return events
      })
      await send({ url: LINK, schoolName: "My school" }).expect(201)
      const seconds = await expectRecorded("success")
      expect(seconds).toBeGreaterThan(0.19)
      expect(seconds).toBeLessThan(30)
    })

    it("tells why the import failed", async () => {
      await send({
        url: "https://ade.example.fr/portal/?encryptedUrl=invented",
        schoolName: "My school",
      }).expect(400)
      await expectRecorded("ade_page_new")
    })

    it("counts the import that an app stopped waiting for", async () => {
      let answerOfSchool = () => {}
      const asked = new Promise<void>((resolve) => {
        mockFetchService.fetchEvents.mockImplementationOnce(() => {
          resolve()
          return new Promise((answer) => {
            answerOfSchool = () => answer(events)
          })
        })
      })
      const server = app.getHttpServer()
      if (!server.listening)
        await new Promise<void>((resolve) => server.listen(0, resolve))
      const { port } = server.address() as AddressInfo
      const phone = new AbortController()
      const waiting = fetch(`http://127.0.0.1:${port}/calendars`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: LINK, schoolName: "My school" }),
        signal: phone.signal,
      }).catch(() => "stopped")
      await asked
      phone.abort()
      expect(await waiting).toBe("stopped")
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(recordDuration).not.toHaveBeenCalled()
      answerOfSchool()
      await expectRecorded("success")
    })

    it("is not recorded for a request that is not an import", async () => {
      await send({ url: LINK }).expect(400)
      await request(app)
        .post("/calendars/sync")
        .send({ tokens: ["none"] })
      expect(recordDuration).not.toHaveBeenCalled()
    })
  })

  describe("POST /calendars/sync", () => {
    let calendar: Calendar

    beforeEach(async () => {
      const mockDate = new Date("2022-01-05T12:00:00Z")
      jest.useFakeTimers({
        doNotFake: ["nextTick", "setImmediate"],
        now: mockDate,
      })

      calendar = await calendarFactory()
        .school()
        .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") })
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it("fetches a calendar", async () => {
      const { body } = await request(app)
        .post("/calendars/sync")
        .send({
          tokens: [calendar.token],
        })

      expect(body).toHaveLength(1)
      expect(body[0].calendar.id).toBe(calendar.id)
      expect(body[0].events).toHaveLength(1)
      expect(body[0].events[0].uid).toBe(events[0].uid)
    })

    // Every installed app reads a bare array here, and fails on anything else.
    it("answers a bare array, without the calendars it does not have", async () => {
      const { body } = await request(app)
        .post("/calendars/sync")
        .send({ tokens: ["missing-token", calendar.token] })
        .expect(201)

      expect(body).toEqual([
        {
          calendar: expect.objectContaining({ token: calendar.token }),
          events: [expect.objectContaining({ uid: events[0].uid })],
        },
      ])

      const missing = await request(app)
        .post("/calendars/sync")
        .send({ tokens: ["missing-token"] })
        .expect(201)
      expect(missing.body).toEqual([])
    })

    it("negotiates br, gzip, and identity per Accept-Encoding q values", async () => {
      const plain = await request(app)
        .post("/calendars/sync")
        .set("Accept-Encoding", "identity")
        .send({ tokens: [calendar.token] })
        .expect(201)
      const brotli = await request(app)
        .post("/calendars/sync")
        .set("Accept-Encoding", "br, gzip")
        .send({ tokens: [calendar.token] })
        .expect(201)
      const brDisabled = await request(app)
        .post("/calendars/sync")
        .set("Accept-Encoding", "br;q=0, gzip;q=1")
        .send({ tokens: [calendar.token] })
        .expect(201)

      expect(plain.headers["content-encoding"]).toBeUndefined()
      expect(brotli.headers["content-encoding"]).toBe("br")
      expect(brotli.headers["vary"]).toMatch(/Accept-Encoding/i)
      expect(brotli.body).toEqual(plain.body)
      expect(brDisabled.headers["content-encoding"]).toBe("gzip")
      expect(brDisabled.body).toEqual(plain.body)
    })
  })
})
