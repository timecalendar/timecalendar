import { QueueService } from "@lyrolab/nest-shared/queue"
import { Logger } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { subDays, subMinutes } from "date-fns"
import request from "lib/supertest"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import {
  SYNC_CALENDAR_JOB,
  syncCalendarJobOptions,
} from "modules/calendar-sync/jobs/sync-calendar.job"
import { ActiveUsersMetricsService } from "modules/calendar-sync/services/active-users-metrics.service"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { CalendarContentRepository } from "modules/calendar/repositories/calendar-content.repository"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { FetchService } from "modules/fetch/services/fetch.service"
import { CalendarSubject } from "modules/subject/models/calendar-subject.entity"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

// The answers of the server from before `background`. Installed apps read them:
// never update them to make a test pass.
const FROZEN_FIRST_ROUTE =
  '[{"calendar":{"id":"5a0f6f0e-3a51-4c43-9d59-0a7f7f0f5a01","token":"frozen","name":"My Calendar","schoolName":"My School","lastUpdatedAt":"2026-02-03T04:05:06.789Z","createdAt":"2026-01-02T03:04:05.678Z"},"events":[{"uid":"class-1","title":"Cours","allDay":false,"startsAt":"2021-08-30T07:00:00.000Z","endsAt":"2021-08-30T08:00:00.000Z","description":"","location":"Paris","type":"class","teachers":[],"tags":[],"fields":{},"exportedAt":"2020-08-01T07:00:00.000Z","color":"#ff80ff","groupColor":"#ff80ff"}]}]'
const FROZEN_V1 =
  '{"calendars":[{"calendar":{"id":"5a0f6f0e-3a51-4c43-9d59-0a7f7f0f5a01","token":"frozen","name":"My Calendar","schoolName":"My School","lastUpdatedAt":"2026-02-03T04:05:06.789Z","createdAt":"2026-01-02T03:04:05.678Z"},"events":[{"uid":"class-1","title":"Cours","allDay":false,"startsAt":"2021-08-30T07:00:00.000Z","endsAt":"2021-08-30T08:00:00.000Z","description":"","location":"Paris","type":"class","teachers":[],"tags":[],"fields":{},"exportedAt":"2020-08-01T07:00:00.000Z","color":"#ff80ff","groupColor":"#ff80ff"}]}],"statuses":[{"token":"frozen","status":"found"}]}'

describe("CalendarSyncV1Controller", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  const fetchEvents = jest.fn()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [CalendarSyncModule] },
      {
        overrides: [
          {
            provide: FetchService,
            useValue: {
              fetchEvents,
              getMinSyncIntervalMinutes: () =>
                DEFAULT_MIN_SYNC_INTERVAL_MINUTES,
            },
          },
        ],
      },
    )
    dataSource = app.get(DataSource)
  })

  beforeEach(() => {
    fetchEvents.mockReset().mockResolvedValue([])
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const createCalendar = (params: Partial<Calendar> = {}) =>
    calendarFactory()
      .transient({ events: [calendarEventFactory.build({ uid: "class-1" })] })
      .create(params)

  const sync = (tokens: unknown) =>
    request(app).post("/v1/calendars/sync").send({ tokens })

  const withItsClass = (calendar: Calendar) => ({
    calendar: expect.objectContaining({ token: calendar.token }),
    events: [expect.objectContaining({ uid: "class-1" })],
  })

  it("says that every calendar is found", async () => {
    const first = await createCalendar()
    const second = await createCalendar()

    const { body } = await sync([first.token, second.token]).expect(200)

    expect(body.calendars).toHaveLength(2)
    expect(body.calendars).toEqual(
      expect.arrayContaining([withItsClass(first), withItsClass(second)]),
    )
    expect(body.statuses).toEqual([
      { token: first.token, status: "found" },
      { token: second.token, status: "found" },
    ])
  })

  it("names the missing calendars and still answers the others", async () => {
    const calendar = await createCalendar()

    const { body } = await sync(["gone-1", calendar.token, "gone-2"]).expect(
      200,
    )

    expect(body).toEqual({
      calendars: [withItsClass(calendar)],
      statuses: [
        { token: "gone-1", status: "not_found" },
        { token: calendar.token, status: "found" },
        { token: "gone-2", status: "not_found" },
      ],
    })
  })

  it("answers when every calendar is missing", async () => {
    const first = await sync(["gone-1"]).expect(200)
    // The body of an answer is cached, and must not serve other tokens.
    const second = await sync(["gone-2"]).expect(200)

    expect(first.body).toEqual({
      calendars: [],
      statuses: [{ token: "gone-1", status: "not_found" }],
    })
    expect(second.body).toEqual({
      calendars: [],
      statuses: [{ token: "gone-2", status: "not_found" }],
    })
  })

  it("gives one status for a token sent several times", async () => {
    const calendar = await createCalendar()

    const { body } = await sync([
      calendar.token,
      "gone",
      calendar.token,
      "gone",
    ]).expect(200)

    expect(body).toEqual({
      calendars: [withItsClass(calendar)],
      statuses: [
        { token: calendar.token, status: "found" },
        { token: "gone", status: "not_found" },
      ],
    })
  })

  it("answers empty lists for no token", async () => {
    const { body } = await sync([]).expect(200)

    expect(body).toEqual({ calendars: [], statuses: [] })
  })

  it.each([
    ["missing tokens", undefined],
    ["a token that is not a string", [42]],
    ["one token without a list", "abc"],
  ])("rejects %s", async (_case, tokens) => {
    await sync(tokens).expect(400)
  })

  describe.each([
    ["/v1/calendars/sync", 200, FROZEN_V1],
    ["/calendars/sync", 201, FROZEN_FIRST_ROUTE],
  ])("in the background, on %s", (path, status, frozen) => {
    const lastAccessedAt = subDays(new Date(), 13)
    const isDue = { syncPlannedAt: subMinutes(new Date(), 1), lastAccessedAt }

    const refresh = (calendar: Calendar, fields: object) =>
      request(app)
        .post(path)
        .send({ tokens: [calendar.token], ...fields })
        .set("Accept-Encoding", "identity")
    const reload = (calendar: Calendar) =>
      dataSource.getRepository(Calendar).findOneByOrFail({ id: calendar.id })

    it("answers what is saved, asks no school and counts nobody", async () => {
      const countStudent = jest.spyOn(
        app.get(ActiveUsersMetricsService),
        "recordSync",
      )
      const calendar = await createCalendar(isDue)
      const before = await reload(calendar)

      const { body } = await refresh(calendar, { background: true }).expect(
        status,
      )

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(countStudent).not.toHaveBeenCalled()
      expect(await reload(calendar)).toEqual(before)
    })

    it.each([{}, { background: false }])(
      "refreshes from the school and counts the student with %j",
      async (fields) => {
        const countStudent = jest.spyOn(
          app.get(ActiveUsersMetricsService),
          "recordSync",
        )
        const calendar = await createCalendar(isDue)

        await refresh(calendar, fields).expect(status)

        expect(fetchEvents).toHaveBeenCalledTimes(1)
        expect(countStudent).toHaveBeenCalledWith([calendar.token])
        const { lastAccessedAt } = await reload(calendar)
        expect(lastAccessedAt!.getTime()).toBeGreaterThan(
          isDue.lastAccessedAt.getTime(),
        )
      },
    )

    it.each([{}, { background: true }])(
      "gives the bytes from before the field with %j",
      async (fields) => {
        const calendar = await createCalendar({
          id: "5a0f6f0e-3a51-4c43-9d59-0a7f7f0f5a01",
          token: "frozen",
          createdAt: new Date("2026-01-02T03:04:05.678Z"),
          lastUpdatedAt: new Date("2026-02-03T04:05:06.789Z"),
        })

        const { text } = await refresh(calendar, fields).expect(status)

        expect(text).toBe(frozen)
      },
    )

    it.each(["yes", null])("refuses %j", async (background) => {
      const calendar = await createCalendar()
      await refresh(calendar, { background }).expect(400)
    })

    it("serves saved classes and enqueues background refresh with staleWhileRevalidate", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const countStudent = jest.spyOn(
        app.get(ActiveUsersMetricsService),
        "recordSync",
      )
      const calendar = await createCalendar(isDue)

      const { body } = await refresh(calendar, {
        staleWhileRevalidate: true,
      }).expect(status)

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(addBulk).toHaveBeenCalledWith([
        {
          name: SYNC_CALENDAR_JOB,
          data: { calendarId: calendar.id },
          opts: { jobId: calendar.id, ...syncCalendarJobOptions },
        },
      ])
      expect(countStudent).toHaveBeenCalledWith([calendar.token])
      const { lastAccessedAt } = await reload(calendar)
      expect(lastAccessedAt!.getTime()).toBeGreaterThan(
        isDue.lastAccessedAt.getTime(),
      )
    })

    it("still syncs synchronously when staleWhileRevalidate is false", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      await refresh(calendar, { staleWhileRevalidate: false }).expect(status)

      expect(fetchEvents).toHaveBeenCalledTimes(1)
      expect(addBulk).not.toHaveBeenCalled()
    })

    it("still syncs synchronously for a calendar with no saved content", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)
      await dataSource
        .getRepository(CalendarContent)
        .delete({ calendar: { id: calendar.id } })
      fetchEvents.mockResolvedValue([
        fetcherCalendarEventFactory.build({ uid: "class-1" }),
      ])

      const { body } = await refresh(calendar, {
        staleWhileRevalidate: true,
      }).expect(status)

      expect(fetchEvents).toHaveBeenCalledTimes(1)
      expect(addBulk).not.toHaveBeenCalled()
      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
    })

    it("returns saved classes when enqueueing background refresh fails", async () => {
      jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockRejectedValue(new Error("Redis unavailable"))
      const log = jest.spyOn(Logger.prototype, "error").mockReturnValue()
      const calendar = await createCalendar(isDue)

      const { body } = await refresh(calendar, {
        staleWhileRevalidate: true,
      }).expect(status)

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        "Background calendar refresh enqueue failed: Error",
      )
    })

    it("enqueues nothing when both background and staleWhileRevalidate are true", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      await refresh(calendar, {
        background: true,
        staleWhileRevalidate: true,
      }).expect(status)

      expect(fetchEvents).not.toHaveBeenCalled()
      expect(addBulk).not.toHaveBeenCalled()
    })

    it.each(["yes", null])(
      "refuses non-boolean staleWhileRevalidate %j",
      async (staleWhileRevalidate) => {
        const calendar = await createCalendar()
        await refresh(calendar, { staleWhileRevalidate }).expect(400)
      },
    )
  })

  it("compresses the answer like the first route", async () => {
    const calendar = await createCalendar()

    const plain = await sync([calendar.token])
      .set("Accept-Encoding", "identity")
      .expect(200)
    const gzipped = await sync([calendar.token])
      .set("Accept-Encoding", "gzip")
      .expect(200)

    expect(plain.headers["content-encoding"]).toBeUndefined()
    expect(gzipped.headers["content-encoding"]).toBe("gzip")
    expect(gzipped.body).toEqual(plain.body)
  })

  it("keeps the two routes apart in the cache", async () => {
    const calendar = await createCalendar()
    const tokens = [calendar.token]

    for (let round = 0; round < 2; round++) {
      const { body } = await sync(tokens).expect(200)
      const old = await request(app).post("/calendars/sync").send({ tokens })

      expect(old.body).toEqual([withItsClass(calendar)])
      expect(body.calendars).toEqual(old.body)
    }
  })

  it("sends a cancelled class as cancelled, and in the title on the old route", async () => {
    const calendar = await calendarFactory()
      .transient({
        events: [
          calendarEventFactory.build({
            title: "Algèbre",
            fields: { canceled: true },
            source: { title: "MATH101 ANNULE", location: null },
          }),
        ],
      })
      .create()
    await dataSource.getRepository(CalendarSubject).save({
      calendar: { id: calendar.id },
      subjects: [{ name: "algebre", color: "#123456" }],
    })
    const tokens = [calendar.token]

    for (let round = 0; round < 2; round++) {
      const { body } = await sync(tokens).expect(200)
      const old = await request(app).post("/calendars/sync").send({ tokens })
      const [event] = body.calendars[0].events
      const [oldEvent] = old.body[0].events

      expect(event).toMatchObject({
        title: "Algèbre",
        color: "#123456",
        fields: { canceled: true },
      })
      expect(oldEvent).toEqual({ ...event, title: "Annulé : Algèbre" })
      expect(event).not.toHaveProperty("source")
    }
  })

  it("says found, with the last classes, when one refresh fails on our side", async () => {
    const syncPlannedAt = subMinutes(new Date(), 1)
    const broken = await createCalendar({ syncPlannedAt })
    const working = await createCalendar({ syncPlannedAt })
    fetchEvents.mockResolvedValue([
      fetcherCalendarEventFactory.build({ uid: "class-2" }),
    ])
    const contents = app.get(CalendarContentRepository)
    const save = contents.saveWithTransaction.bind(contents)
    jest
      .spyOn(contents, "saveWithTransaction")
      .mockImplementation(async (id, ...rest) => {
        if (id === broken.id) throw new TypeError("quotes a class")
        return save(id, ...rest)
      })
    const log = jest.spyOn(Logger.prototype, "error").mockReturnValue()

    const { body } = await sync([broken.token, working.token]).expect(200)

    expect(body.calendars).toHaveLength(2)
    expect(body.calendars).toEqual(
      expect.arrayContaining([
        withItsClass(broken),
        {
          calendar: expect.objectContaining({ token: working.token }),
          events: [expect.objectContaining({ uid: "class-2" })],
        },
      ]),
    )
    expect(body.statuses).toEqual([
      { token: broken.token, status: "found" },
      { token: working.token, status: "found" },
    ])
    expect(log.mock.calls).toEqual([
      ["Refresh of a calendar failed: TypeError"],
    ])
  })

  it("says found, with the last classes, when the school does not answer", async () => {
    const log = jest.spyOn(Logger.prototype, "error")
    const calendar = await createCalendar({
      syncPlannedAt: subMinutes(new Date(), 1),
    })
    fetchEvents.mockRejectedValue(new Error("the school does not answer"))

    const { body } = await sync([calendar.token]).expect(200)

    expect(fetchEvents).toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    expect(body).toEqual({
      calendars: [withItsClass(calendar)],
      statuses: [{ token: calendar.token, status: "found" }],
    })
  })

  it.each(["findMetadataForSync", "findRawContentAndSubjectsByIds"] as const)(
    "fails the request when the database fails in %s",
    async (query) => {
      const calendar = await createCalendar()
      jest
        .spyOn(app.get(CalendarRepository), query)
        .mockRejectedValue(new Error("the database does not answer"))

      const { body } = await sync([calendar.token, "gone"]).expect(500)

      expect(body).not.toHaveProperty("statuses")
      expect(body).not.toHaveProperty("calendars")
    },
  )

  describe("when the classes of a calendar were never saved", () => {
    let calendar: Calendar
    let bare: Calendar

    beforeEach(async () => {
      calendar = await createCalendar()
      bare = await createCalendar()
      await dataSource
        .getRepository(CalendarContent)
        .delete({ calendar: { id: bare.id } })
    })

    it("says found and leaves it out, so that the device keeps its classes", async () => {
      const { body } = await sync([bare.token, calendar.token]).expect(200)

      expect(body).toEqual({
        calendars: [withItsClass(calendar)],
        statuses: [
          { token: bare.token, status: "found" },
          { token: calendar.token, status: "found" },
        ],
      })
    })

    it("says found when it is the only one", async () => {
      const { body } = await sync([bare.token]).expect(200)

      expect(body).toEqual({
        calendars: [],
        statuses: [{ token: bare.token, status: "found" }],
      })
    })

    it("stays found when another calendar is deleted during the read", async () => {
      const deleted = await createCalendar()
      const repository = app.get(CalendarRepository)
      const readContent =
        repository.findRawContentAndSubjectsByIds.bind(repository)
      jest
        .spyOn(repository, "findRawContentAndSubjectsByIds")
        .mockImplementationOnce(async (ids) => {
          await dataSource.getRepository(Calendar).delete({ id: deleted.id })
          return readContent(ids)
        })

      const { body } = await sync([
        bare.token,
        deleted.token,
        calendar.token,
      ]).expect(200)

      expect(body).toEqual({
        calendars: [withItsClass(calendar)],
        statuses: [
          { token: bare.token, status: "found" },
          { token: deleted.token, status: "not_found" },
          { token: calendar.token, status: "found" },
        ],
      })
    })

    it("gives the classes once the school answers", async () => {
      await dataSource
        .getRepository(Calendar)
        .update(bare.id, { syncPlannedAt: subMinutes(new Date(), 1) })
      fetchEvents.mockResolvedValue([
        fetcherCalendarEventFactory.build({ uid: "class-1" }),
      ])

      const { body } = await sync([bare.token]).expect(200)

      expect(body.calendars).toEqual([withItsClass(bare)])
    })

    it("still sends it empty on the first route", async () => {
      const { body } = await request(app)
        .post("/calendars/sync")
        .send({ tokens: [bare.token] })
        .expect(201)

      expect(body).toEqual([
        {
          calendar: expect.objectContaining({ token: bare.token }),
          events: [],
        },
      ])
    })
  })

  it("fails the request when only the classes of a calendar disappear", async () => {
    const calendar = await createCalendar()
    const repository = app.get(CalendarRepository)
    jest
      .spyOn(repository, "findRawContentAndSubjectsByIds")
      .mockResolvedValueOnce([])

    const { body } = await sync([calendar.token]).expect(500)

    expect(body).not.toHaveProperty("statuses")
  })

  describe("when a calendar is deleted while the server reads it", () => {
    let kept: Calendar
    let deleted: Calendar

    beforeEach(async () => {
      kept = await createCalendar()
      deleted = await createCalendar()
      const repository = app.get(CalendarRepository)
      const readContent =
        repository.findRawContentAndSubjectsByIds.bind(repository)
      jest
        .spyOn(repository, "findRawContentAndSubjectsByIds")
        .mockImplementationOnce(async (ids) => {
          await dataSource.getRepository(Calendar).delete({ id: deleted.id })
          return readContent(ids)
        })
    })

    it("is not found, and never comes back without its classes", async () => {
      const { body } = await sync([deleted.token, kept.token]).expect(200)

      expect(body).toEqual({
        calendars: [withItsClass(kept)],
        statuses: [
          { token: deleted.token, status: "not_found" },
          { token: kept.token, status: "found" },
        ],
      })
    })

    it("is left out of the bare array", async () => {
      const { body } = await request(app)
        .post("/calendars/sync")
        .send({ tokens: [deleted.token, kept.token] })
        .expect(201)

      expect(body).toEqual([withItsClass(kept)])
    })
  })
})
