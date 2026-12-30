import { QueueService } from "@lyrolab/nest-shared/queue"
import { Logger, ValidationPipe } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Job } from "bullmq"
import { IsArray, IsBoolean, IsString, ValidateIf } from "class-validator"
import { subDays, subMinutes } from "date-fns"
import request from "lib/supertest"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import {
  SYNC_CALENDAR_JOB,
  SyncCalendarJob,
  SyncCalendarJobData,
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

    it("serves saved classes, returns X-Sync-Revalidating, and enqueues background refresh with X-Sync-Mode: swr", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const countStudent = jest.spyOn(
        app.get(ActiveUsersMetricsService),
        "recordSync",
      )
      const calendar = await createCalendar(isDue)

      const { body, headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(headers["x-sync-revalidating"]).toBe("1")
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

    it("returns X-Sync-Revalidating on 304 Not Modified when SWR enqueues background refresh", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      const first = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)
      const etag = first.headers["etag"]
      expect(etag).toBeTruthy()
      expect(first.headers["x-sync-revalidating"]).toBe("1")

      const conditional = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .set("If-None-Match", etag)
        .expect(304)

      expect(conditional.headers["etag"]).toBe(etag)
      expect(conditional.headers["x-sync-revalidating"]).toBe("1")
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(addBulk).toHaveBeenCalledTimes(2)
    })

    it("keeps request body compatible with old strict forbidNonWhitelisted validation", async () => {
      class OldSyncCalendarsDto {
        @IsArray()
        @IsString({ each: true })
        tokens!: string[]

        @ValidateIf((_, value) => value !== undefined)
        @IsBoolean()
        background?: boolean
      }

      const strictPipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      })
      const calendar = await createCalendar(isDue)
      const swrBody = { tokens: [calendar.token] }

      await expect(
        strictPipe.transform(swrBody, {
          type: "body",
          metatype: OldSyncCalendarsDto,
        }),
      ).resolves.toMatchObject({ tokens: [calendar.token] })

      // Unknown body fields like `staleWhileRevalidate` are rejected with 400.
      await refresh(calendar, { staleWhileRevalidate: true }).expect(400)
    })

    it("still syncs synchronously when X-Sync-Mode is absent or unknown", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      const { headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "sync")
        .expect(status)

      expect(fetchEvents).toHaveBeenCalledTimes(1)
      expect(addBulk).not.toHaveBeenCalled()
      expect(headers["x-sync-revalidating"]).toBeUndefined()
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

      const { body, headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)

      expect(fetchEvents).toHaveBeenCalledTimes(1)
      expect(addBulk).not.toHaveBeenCalled()
      expect(headers["x-sync-revalidating"]).toBeUndefined()
      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
    })

    it("returns saved classes without X-Sync-Revalidating when enqueueing background refresh fails", async () => {
      jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockRejectedValue(new Error("Redis unavailable"))
      const log = jest.spyOn(Logger.prototype, "error").mockReturnValue()
      const calendar = await createCalendar(isDue)

      const { body, headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(headers["x-sync-revalidating"]).toBeUndefined()
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        "Background calendar refresh enqueue failed: Error",
      )
    })

    it("enqueues nothing when both background and X-Sync-Mode: swr are set", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      const { headers } = await refresh(calendar, { background: true })
        .set("X-Sync-Mode", "swr")
        .expect(status)

      expect(fetchEvents).not.toHaveBeenCalled()
      expect(addBulk).not.toHaveBeenCalled()
      expect(headers["x-sync-revalidating"]).toBeUndefined()
    })

    it("serves read-only cache without fetching or enqueueing with X-Sync-Mode: cache-only", async () => {
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])
      const countStudent = jest.spyOn(
        app.get(ActiveUsersMetricsService),
        "recordSync",
      )
      const calendar = await createCalendar(isDue)
      const before = await reload(calendar)

      const { body, headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(headers["x-sync-revalidating"]).toBeUndefined()
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(addBulk).not.toHaveBeenCalled()
      expect(countStudent).not.toHaveBeenCalled()
      expect(await reload(calendar)).toEqual(before)
    })

    it("makes a manual refresh wait for an active SWR worker holding syncPlannedAt and return updated content", async () => {
      const calendar = await createCalendar(isDue)
      let releaseUpstream!: () => void
      const upstreamStarted = new Promise<void>((resolve) => {
        fetchEvents.mockImplementationOnce(
          () =>
            new Promise((resolveFetch) => {
              resolve()
              releaseUpstream = () =>
                resolveFetch([
                  fetcherCalendarEventFactory.build({
                    uid: "class-updated",
                    location: "Room B2",
                  }),
                ])
            }),
        )
      })

      const workerPromise = app.get(SyncCalendarJob).process({
        data: { calendarId: calendar.id },
      } as Job<SyncCalendarJobData>)
      await upstreamStarted

      // Worker has already moved syncPlannedAt forward while upstream is in flight.
      const claimedRow = await reload(calendar)
      expect(claimedRow.syncPlannedAt.getTime()).toBeGreaterThan(Date.now())

      // A cache-only follow-up while worker is active observes X-Sync-Revalidating: 1.
      const duringWorker = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)
      expect(duringWorker.headers["x-sync-revalidating"]).toBe("1")
      expect(duringWorker.body.calendars ?? duringWorker.body).toEqual([
        withItsClass(calendar),
      ])

      // A manual (non-SWR) refresh waits for the worker instead of returning stale rows.
      let manualDone = false
      const manualPromise = refresh(calendar, {})
        .expect(status)
        .then((res) => {
          manualDone = true
          return res
        })

      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(manualDone).toBe(false)

      releaseUpstream()
      const [, manualRes] = await Promise.all([workerPromise, manualPromise])
      const returned = manualRes.body.calendars ?? manualRes.body
      expect(returned).toHaveLength(1)
      expect(returned[0].events).toEqual([
        expect.objectContaining({
          uid: "class-updated",
          location: "Room B2",
        }),
      ])
      expect(manualRes.headers["x-sync-revalidating"]).toBeUndefined()

      // Once worker finishes, cache-only no longer sets X-Sync-Revalidating.
      const afterWorker = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)
      expect(afterWorker.headers["x-sync-revalidating"]).toBeUndefined()
    })

    it("returns X-Sync-Revalidating on a cache-only poll while the SWR job is still queued in BullMQ", async () => {
      jest.spyOn(app.get(QueueService), "addBulk").mockResolvedValue([])
      const calendar = await createCalendar(isDue)

      // 1. SWR enqueues the job; worker has NOT started executing yet.
      const swrRes = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)
      expect(swrRes.headers["x-sync-revalidating"]).toBe("1")

      // 2. A cache-only poll while the job is still waiting in BullMQ observes X-Sync-Revalidating: 1.
      const whileQueued = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)
      expect(whileQueued.headers["x-sync-revalidating"]).toBe("1")
      expect(fetchEvents).not.toHaveBeenCalled()

      // 3. Once the worker finishes, the queued marker is cleared.
      fetchEvents.mockResolvedValueOnce([
        fetcherCalendarEventFactory.build({ uid: "class-after-queue" }),
      ])
      await app.get(SyncCalendarJob).process({
        data: { calendarId: calendar.id },
      } as Job<SyncCalendarJobData>)

      const afterRun = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)
      expect(afterRun.headers["x-sync-revalidating"]).toBeUndefined()
    })

    it("bounds stalled addBulk enqueue latency and handles late rejections without blocking cached data", async () => {
      let rejectLater!: (error: Error) => void
      jest.spyOn(app.get(QueueService), "addBulk").mockImplementation(
        () =>
          new Promise((_, reject) => {
            rejectLater = reject
          }),
      )
      const warnLog = jest.spyOn(Logger.prototype, "warn").mockReturnValue()
      const errorLog = jest.spyOn(Logger.prototype, "error").mockReturnValue()
      const calendar = await createCalendar(isDue)

      const startedAt = Date.now()
      const { body, headers } = await refresh(calendar, {})
        .set("X-Sync-Mode", "swr")
        .expect(status)
      const elapsedMs = Date.now() - startedAt

      expect(body.calendars ?? body).toEqual([withItsClass(calendar)])
      expect(headers["x-sync-revalidating"]).toBeUndefined()
      expect(elapsedMs).toBeLessThan(2_000)
      expect(fetchEvents).not.toHaveBeenCalled()
      expect(warnLog).toHaveBeenCalledWith(
        expect.stringContaining(
          "Background calendar refresh enqueue timed out",
        ),
      )

      // Late rejection after the timeout must be caught cleanly (no unhandledRejection)
      // and clear the queued marker.
      rejectLater(new Error("Redis connection reset"))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(errorLog).toHaveBeenCalledWith(
        "Background calendar refresh enqueue failed: Error",
      )
      const afterLateFailure = await refresh(calendar, {})
        .set("X-Sync-Mode", "cache-only")
        .expect(status)
      expect(afterLateFailure.headers["x-sync-revalidating"]).toBeUndefined()
    })
  })

  it("compresses the answer like the first route and negotiates br vs gzip per RFC 9110", async () => {
    const calendar = await createCalendar()

    const plain = await sync([calendar.token])
      .set("Accept-Encoding", "identity")
      .expect(200)
    const gzipped = await sync([calendar.token])
      .set("Accept-Encoding", "gzip")
      .expect(200)
    const brotli = await sync([calendar.token])
      .set("Accept-Encoding", "br, gzip")
      .expect(200)
    const brDisallowed = await sync([calendar.token])
      .set("Accept-Encoding", "br;q=0, gzip;q=1")
      .expect(200)

    expect(plain.headers["content-encoding"]).toBeUndefined()
    expect(plain.headers["vary"]).toMatch(/Accept-Encoding/i)
    expect(gzipped.headers["content-encoding"]).toBe("gzip")
    expect(gzipped.headers["vary"]).toMatch(/Accept-Encoding/i)
    expect(gzipped.body).toEqual(plain.body)
    expect(brotli.headers["content-encoding"]).toBe("br")
    expect(brotli.headers["vary"]).toMatch(/Accept-Encoding/i)
    expect(brotli.body).toEqual(plain.body)
    expect(brDisallowed.headers["content-encoding"]).toBe("gzip")
    expect(brDisallowed.body).toEqual(plain.body)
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

  describe("conditional sync with ETag and If-None-Match", () => {
    it("returns an ETag on 200 and 304 Not Modified with empty body when unchanged", async () => {
      const calendar = await createCalendar()
      const first = await sync([calendar.token]).expect(200)
      const etag = first.headers.etag
      expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
      expect(first.headers["cache-control"]).toBe("no-store")

      const contentSpy = jest.spyOn(
        app.get(CalendarRepository),
        "findRawContentAndSubjectsByIds",
      )

      const second = await sync([calendar.token])
        .set("If-None-Match", etag)
        .expect(304)
      expect(second.headers.etag).toBe(etag)
      expect(second.headers["cache-control"]).toBe("no-store")
      expect(second.text).toBe("")
      expect(contentSpy).not.toHaveBeenCalled()

      // Weak ETag and comma-separated If-None-Match also match per RFC 9110.
      const weak = await sync([calendar.token])
        .set("If-None-Match", `"stale-tag", W/${etag}`)
        .expect(304)
      expect(weak.headers.etag).toBe(etag)
      expect(weak.text).toBe("")
    })

    it("invalidates the ETag immediately when an event, name, or token set changes", async () => {
      const first = await createCalendar()
      const second = await createCalendar()

      const initial = await sync([first.token]).expect(200)
      const etag1 = initial.headers.etag

      // 1. Adding a token to the request changes the ETag and returns 200.
      const withSecond = await sync([first.token, second.token])
        .set("If-None-Match", etag1)
        .expect(200)
      expect(withSecond.headers.etag).not.toBe(etag1)
      expect(withSecond.body.calendars).toHaveLength(2)

      // 2. Editing one event changes content ctid/xmin and invalidates ETag immediately.
      await dataSource
        .getRepository(CalendarContent)
        .update(
          { calendar: { id: first.id } },
          { events: [calendarEventFactory.build({ uid: "class-edited" })] },
        )
      const afterEdit = await sync([first.token])
        .set("If-None-Match", etag1)
        .expect(200)
      const etag2 = afterEdit.headers.etag
      expect(etag2).not.toBe(etag1)
      expect(afterEdit.body.calendars[0].events[0].uid).toBe("class-edited")

      // 3. Renaming the calendar invalidates ETag immediately.
      await dataSource
        .getRepository(Calendar)
        .update({ id: first.id }, { name: "Renamed Calendar" })
      const afterRename = await sync([first.token])
        .set("If-None-Match", etag2)
        .expect(200)
      expect(afterRename.headers.etag).not.toBe(etag2)
      expect(afterRename.body.calendars[0].calendar.name).toBe(
        "Renamed Calendar",
      )
    })

    it("also supports ETag and 304 on legacy POST /calendars/sync without breaking 201 clients", async () => {
      const calendar = await createCalendar()
      const first = await request(app)
        .post("/calendars/sync")
        .send({ tokens: [calendar.token] })
        .expect(201)
      const etag = first.headers.etag
      expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
      expect(first.headers["cache-control"]).toBe("no-store")

      const second = await request(app)
        .post("/calendars/sync")
        .send({ tokens: [calendar.token] })
        .set("If-None-Match", etag)
        .expect(304)
      expect(second.headers.etag).toBe(etag)
      expect(second.headers["cache-control"]).toBe("no-store")
      expect(second.text).toBe("")
    })
  })
})
