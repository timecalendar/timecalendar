import { Logger } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { addDays, subDays } from "date-fns"
import request from "lib/supertest"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarRefreshRepository } from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import {
  CalendarFetchClassification,
  CalendarFetchFailure,
} from "modules/fetch/models/calendar-fetch-failure"
import { FetchService } from "modules/fetch/services/fetch.service"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

/** Day 0 of each story. The apps only refresh when a student opens them. */
const START = new Date("2026-11-02T08:00:00.000Z")
const HOST = "ade.school.example"

describe("a calendar that no longer refreshes", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  /** What each link answers. A link that is not here works. */
  const failures = new Map<string, CalendarFetchClassification>()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [CalendarSyncModule] },
      {
        overrides: [
          {
            provide: FetchService,
            useValue: {
              fetchEvents: async ({ url }: { url: string }) => {
                const failure = failures.get(url)
                if (failure)
                  throw new CalendarFetchFailure(failure, new Error(failure))
                return [fetcherCalendarEventFactory.build()]
              },
              getMinSyncIntervalMinutes: () =>
                DEFAULT_MIN_SYNC_INTERVAL_MINUTES,
            },
          },
        ],
      },
    )
    dataSource = app.get(DataSource)
  })

  const goToDay = (day: number) =>
    jest.setSystemTime(START.getTime() + day * 24 * 60 * 60 * 1000)

  beforeEach(() => {
    failures.clear()
    // Only the clock is fake: the requests and the database keep their timers.
    jest.useFakeTimers({
      doNotFake: [
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
      ],
    })
    goToDay(0)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  const linkOf = (name: string, host = HOST) =>
    `https://${host}/anonymous_cal.jsp?data=${name}`

  const createCalendar = (url: string) =>
    calendarFactory()
      .transient({
        events: [calendarEventFactory.build({ exportedAt: subDays(START, 1) })],
      })
      .create({ url, syncPlannedAt: START, lastUpdatedAt: START })

  const createClassmates = (count: number, host?: string) =>
    Promise.all(
      Array.from({ length: count }, (_, index) =>
        createCalendar(linkOf(`mate-${index}`, host)),
      ),
    )

  const open = async ({ token }: Calendar) => {
    const { body } = await request(app)
      .post("/v1/calendars/sync")
      .send({ tokens: [token] })
      .expect(200)
    expect(body.statuses[0]).toMatchObject({ token, status: "found" })
    return body.statuses[0].problem
  }

  const openOnDays = async (calendars: Calendar[], days: number[]) => {
    for (const day of days) {
      goToDay(day)
      for (const calendar of calendars) await open(calendar)
    }
  }

  const isoDay = (day: number) => addDays(START, day).toISOString()

  it("says that one link is dead while the links of the others work", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    await openOnDays([mine, ...mates], [0.1])
    failures.set(mine.url, "http_client")

    await openOnDays([mine, ...mates], [1, 2, 4])
    goToDay(5)
    expect(await open(mine)).toBeUndefined()
    goToDay(6)
    expect(await open(mine)).toEqual({
      state: "link_dead",
      since: new Date(START.getTime() + 2.4 * 60 * 60 * 1000).toISOString(),
      isEmpty: false,
      needsNewLink: true,
    })
  })

  it("says it for everybody when the school cancelled the links, and a few have a new one", async () => {
    const cancelled = await createClassmates(4)
    await openOnDays(cancelled, [0.1])
    for (const { url } of cancelled) failures.set(url, "no_events")
    await openOnDays(cancelled, [1, 2, 3])
    const renewed = await Promise.all(
      ["new-1", "new-2", "new-3"].map((name) => createCalendar(linkOf(name))),
    )
    await openOnDays(renewed, [4])

    goToDay(6)
    for (const calendar of cancelled)
      expect(await open(calendar)).toMatchObject({
        state: "link_dead",
        isEmpty: true,
      })
    expect(await open(renewed[0])).toBeUndefined()
  })

  it("waits with the students of a school closed for 17 days, then forgets it", async () => {
    const calendars = await createClassmates(5)
    await openOnDays(calendars, [1])
    for (const { url } of calendars) failures.set(url, "authentication")

    await openOnDays(calendars, [2, 4, 6])
    expect(await open(calendars[0])).toBeUndefined()
    for (const day of [7, 12, 18]) {
      goToDay(day)
      for (const calendar of calendars)
        expect(await open(calendar)).toEqual({
          state: "school_silent",
          since: isoDay(1),
          isEmpty: false,
          needsNewLink: false,
        })
    }

    failures.clear()
    goToDay(19)
    for (const calendar of calendars)
      expect(await open(calendar)).toBeUndefined()
  })

  it("proposes a new link when a school is silent for 30 days", async () => {
    const [calendar] = await createClassmates(1)
    await openOnDays([calendar], [1])
    failures.set(calendar.url, "dns_permanent")

    await openOnDays([calendar], [2, 15])
    goToDay(30)
    expect(await open(calendar)).toMatchObject({ needsNewLink: false })
    goToDay(31)
    expect(await open(calendar)).toMatchObject({
      state: "school_silent",
      needsNewLink: true,
    })
  })

  it("says nothing after three weeks without the app and one failure", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    await openOnDays([mine], [0.1])
    failures.set(mine.url, "http_client")
    await openOnDays(mates, [21])

    expect(await open(mine)).toBeUndefined()
  })

  it("counts days, not openings", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    failures.set(mine.url, "http_client")
    await openOnDays([mine], [0.1, 0.2, 0.3, 0.4])
    await openOnDays(mates, [5.9])

    goToDay(6)
    expect(await open(mine)).toBeUndefined()
    goToDay(7)
    expect(await open(mine)).toMatchObject({ state: "link_dead" })
  })

  it("does not call a link dead when the school is slow for it", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    failures.set(mine.url, "timeout")

    await openOnDays([mine, ...mates], [0.1, 2, 4])
    goToDay(6)
    expect(await open(mine)).toBeUndefined()
  })

  it("starts again after a success", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    failures.set(mine.url, "http_client")
    await openOnDays([mine, ...mates], [0.1, 2, 4])
    failures.clear()
    await openOnDays([mine], [5])
    failures.set(mine.url, "http_client")

    await openOnDays([mine, ...mates], [6, 7])
    goToDay(8)
    expect(await open(mine)).toBeUndefined()
  })

  it("does not count another site of the school, nor a second copy of the link", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const elsewhere = await createClassmates(3, "ade2.school.example")
    failures.set(mine.url, "http_client")
    await openOnDays([mine, ...elsewhere], [0.1, 2, 4])

    goToDay(6)
    expect(await open(mine)).toMatchObject({ state: "school_silent" })

    const sameLink = await Promise.all(
      [1, 2, 3].map(() => createCalendar(linkOf("shared"))),
    )
    await openOnDays(sameLink, [6.1])
    expect(await open(mine)).toBeUndefined()
  })

  /** Two hundred students imported the same link, and it works now. */
  const createCopies = async (link: string) => {
    const copies = await calendarFactory().createList(200, {
      url: link,
      syncPlannedAt: addDays(START, 30),
    })
    const repository = app.get(CalendarRefreshRepository)
    for (const { id, url } of copies) await repository.recordSuccess(id, url)
  }

  it("does not call a school silent when the same link works for many", async () => {
    const mine = await createCalendar(linkOf("mine"))
    failures.set(mine.url, "http_client")
    await openOnDays([mine], [0.1, 2, 4])
    await createCopies(mine.url)

    goToDay(6)
    expect(await open(mine)).toBeUndefined()
  })

  it("finds the other links behind many copies of one", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    failures.set(mine.url, "http_client")
    await openOnDays([mine], [0.1, 2, 4])
    await openOnDays(mates, [5])
    // Newer than the others.
    goToDay(5.5)
    await createCopies(linkOf("shared"))

    goToDay(6)
    expect(await open(mine)).toMatchObject({ state: "link_dead" })
  })

  it("starts again after a success that only the calendar knows", async () => {
    const mine = await createCalendar(linkOf("mine"))
    const mates = await createClassmates(3)
    failures.set(mine.url, "http_client")
    await openOnDays([mine, ...mates], [0.1, 2, 4])
    // A server of the version before reads the classes during a deployment.
    await dataSource
      .getRepository(Calendar)
      .update(mine.id, { lastUpdatedAt: addDays(START, 5) })

    goToDay(6)
    expect(await open(mine)).toBeUndefined()
    expect(
      await dataSource
        .getRepository(CalendarRefresh)
        .findOneByOrFail({ calendarId: mine.id }),
    ).toMatchObject({
      workedAt: addDays(START, 5),
      failingSince: addDays(START, 6),
      failedDays: 1,
    })
  })

  it("counts from a success that only the calendar knows, before any failure", async () => {
    const mine = await createCalendar(linkOf("mine"))
    await openOnDays([mine], [0.1])
    await dataSource
      .getRepository(Calendar)
      .update(mine.id, { lastUpdatedAt: addDays(START, 39) })
    failures.set(mine.url, "http_client")

    await openOnDays([mine], [40, 42])
    goToDay(45)
    expect(await open(mine)).toEqual({
      state: "school_silent",
      since: isoDay(39),
      isEmpty: false,
      needsNewLink: false,
    })
  })

  describe("when the failures cannot be read or written", () => {
    beforeEach(() => {
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)
      breakWith(() => Promise.reject(new Error("no table")))
    })

    const breakWith = (answer: () => Promise<never>) => {
      const repository = app.get(CalendarRefreshRepository)
      for (const method of [
        "recordSuccess",
        "recordFailure",
        "findEvidence",
      ] as const)
        jest.spyOn(repository, method).mockImplementation(answer)
    }

    afterEach(() => jest.restoreAllMocks())

    it.each(["success", "http_client"] as const)(
      "still gives the classes (%s)",
      async (outcome) => {
        const mine = await createCalendar(linkOf("mine"))
        if (outcome !== "success") failures.set(mine.url, outcome)
        goToDay(1)
        const { body } = await request(app)
          .post("/v1/calendars/sync")
          .send({ tokens: [mine.token] })
          .expect(200)
        expect(body.calendars[0].events).toHaveLength(1)
        expect(body.statuses[0].problem).toBeUndefined()
      },
    )

    it("does not wait for a table that is locked", async () => {
      breakWith(() => new Promise(() => undefined))
      const mine = await createCalendar(linkOf("mine"))
      goToDay(1)
      expect(await open(mine)).toBeUndefined()
    })

    it("frees the connections that a locked table held", async () => {
      jest.restoreAllMocks()
      const mine = await createCalendar(linkOf("mine"))
      goToDay(1)
      const holder = dataSource.createQueryRunner()
      await holder.startTransaction()
      try {
        await holder.query(
          `LOCK TABLE "calendar_refresh" IN ACCESS EXCLUSIVE MODE`,
        )
        const { body } = await request(app)
          .post("/v1/calendars/sync")
          .send({ tokens: [mine.token] })
          .expect(200)
        expect(body.calendars[0].events).toHaveLength(1)
        expect(
          await holder.query(
            `SELECT "query" FROM pg_stat_activity
             WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`,
          ),
        ).toEqual([])
      } finally {
        await holder.rollbackTransaction()
        await holder.release()
      }
    })

    it("still adds a calendar", async () => {
      await request(app)
        .post("/calendars")
        .send({ url: linkOf("new"), schoolName: "School", name: "L3" })
        .expect(201)
    })
  })

  it("finds the true date of classes that stopped before the table existed", async () => {
    const mine = await createCalendar(linkOf("mine"))
    failures.set(mine.url, "http_client")
    goToDay(1)
    await open(mine)

    const read = subDays(START, 1)
    expect(
      await dataSource
        .getRepository(CalendarRefresh)
        .findOneByOrFail({ calendarId: mine.id }),
    ).toMatchObject({
      workedAt: read,
      failingSince: addDays(START, 1),
      failedDays: 1,
    })
    expect(
      await dataSource.getRepository(Calendar).findOneByOrFail({ id: mine.id }),
    ).toMatchObject({ lastUpdatedAt: START })
  })

  it("adds nothing to the answer of the installed Flutter app", async () => {
    const mine = await createCalendar(linkOf("mine"))
    failures.set(mine.url, "http_client")
    await openOnDays([mine], [0.1, 2, 4])
    goToDay(6)
    expect(await open(mine)).toBeDefined()

    const findProblems = jest.spyOn(
      app.get(CalendarRefreshService),
      "findProblems",
    )
    const { body } = await request(app)
      .post("/calendars/sync")
      .send({ tokens: [mine.token] })
      .expect(201)
    expect(Object.keys(body[0]).sort()).toEqual(["calendar", "events"])
    expect(findProblems).not.toHaveBeenCalled()
  })
})
