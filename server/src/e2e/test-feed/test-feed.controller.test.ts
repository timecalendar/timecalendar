import { AddressInfo } from "node:net"
import { MODULE_METADATA } from "@nestjs/common/constants"
import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { CalendarLogModule } from "modules/calendar-log/calendar-log.module"
import { CalendarChangeGet } from "modules/calendar-log/models/dto/calendar-change-get.dto"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import createTestApp from "test-utils/create-test-app"
import {
  buildTestFeed,
  buildTestFeedEvents,
  TestFeedVersion,
} from "./test-feed"
import { TEST_FEED_PATH } from "./test-feed.controller"
import { TestFeedModule, testFeedModules } from "./test-feed.module"
import { TestFeedRepository } from "./test-feed.repository"
import { MAX_CHANGED_FEEDS, TestFeedService } from "./test-feed.service"

describe("test feed", () => {
  describe("timetable", () => {
    const first = { version: "first", ids: "original" } as const

    it.each([
      "2026-12-23T23:59:59.000Z",
      "2026-12-27T23:59:59.000Z",
      "2026-12-28T00:00:00.000Z",
    ])("always has past classes, and a next week to change, at %s", (date) => {
      const now = new Date(date)
      const events = parseIcal(buildTestFeed(first, now))

      expect(events).toHaveLength(36)
      expect(events[0].start.getTime()).toBeLessThan(now.getTime())

      const uids = new Set(events.map(({ uid }) => uid))
      expect(uids.size).toBe(36)

      const moved = buildTestFeedEvents({ ...first, version: "moved" }, now)
      const changed = moved.filter(
        (event, i) => event.startsAt.getTime() !== events[i].start.getTime(),
      )
      expect(changed).toHaveLength(1)
      expect(changed[0].startsAt.getTime()).toBeGreaterThan(now.getTime())
    })

    it("says the same thing all week long", () => {
      expect(buildTestFeedEvents(first, new Date("2026-12-21T00:00Z"))).toEqual(
        buildTestFeedEvents(first, new Date("2026-12-27T23:59Z")),
      )
    })

    it("changes every id, and gives some to another class, when renumbered", () => {
      const now = new Date()
      const before = buildTestFeedEvents(first, now)
      const after = buildTestFeedEvents(
        { version: "renumbered", ids: "renumbered" },
        now,
      )
      const withoutUid = (events: typeof before) =>
        events.map((event) => ({ ...event, uid: null }))

      expect(withoutUid(after)).toEqual(withoutUid(before))
      expect(after.some((event, i) => event.uid === before[i].uid)).toBe(false)
      const known = new Set(before.map(({ uid }) => uid))
      expect(after.filter(({ uid }) => known.has(uid))).toHaveLength(15)
    })
  })

  describe("registration", () => {
    it.each([
      ["test", [TestFeedModule]],
      ["development", [TestFeedModule]],
      ["production", []],
      ["preprod", []],
      ["", []],
    ])("with NODE_ENV=%s", (environment, modules) => {
      expect(testFeedModules(environment)).toEqual(modules)
    })

    const serverHasTestFeedIn = (environment: string | undefined) => {
      const previous = process.env.NODE_ENV
      let modules: { name?: string }[] = []
      if (environment === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = environment
      try {
        jest.isolateModules(() => {
          const { AppModule } =
            require("app.module") as typeof import("app.module")
          modules = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule)
        })
      } finally {
        process.env.NODE_ENV = previous
      }
      expect(modules.map(({ name }) => name)).toContain("CalendarSyncModule")
      return modules.some(({ name }) => name === "TestFeedModule")
    }

    it.each([
      ["production", false],
      [undefined, false],
      ["development", true],
    ])("in the whole server started with NODE_ENV=%s", (environment, there) => {
      expect(serverHasTestFeedIn(environment)).toBe(there)
    })
  })

  describe("memory", () => {
    const createService = () =>
      new TestFeedService({
        makeDue: () => Promise.resolve(0),
      } as unknown as TestFeedRepository)
    const sizeOf = (service: TestFeedService) => service["states"].size
    const classesOf = (service: TestFeedService, name: string) =>
      parseIcal(service.build(name)).length

    it("keeps nothing for a feed read, or back to its first version", async () => {
      const service = createService()

      service.build("alice")
      await service.select("alice", "first", [])
      expect(sizeOf(service)).toBe(0)

      await service.select("alice", "cancelled", [])
      expect(sizeOf(service)).toBe(1)
      await service.select("alice", "first", [])
      expect(sizeOf(service)).toBe(0)
    })

    it("forgets the oldest choice after the last allowed name", async () => {
      const service = createService()
      const select = (name: string) => service.select(name, "cancelled", [])

      for (let i = 0; i < MAX_CHANGED_FEEDS; i++) await select(`feed-${i}`)
      await select("feed-0")
      await select("one-more")

      expect(sizeOf(service)).toBe(MAX_CHANGED_FEEDS)
      expect(classesOf(service, "feed-0")).toBe(35)
      expect(classesOf(service, "one-more")).toBe(35)
      expect(classesOf(service, "feed-1")).toBe(36)
    })
  })

  describe("import and refresh", () => {
    let app: NestExpressApplication

    beforeAll(async () => {
      app = await createTestApp({
        imports: [CalendarSyncModule, CalendarLogModule, TestFeedModule],
      })
      await app.listen(0, "127.0.0.1")
    })

    const importFeed = async (name: string): Promise<string> => {
      const { port } = app.getHttpServer().address() as AddressInfo
      const { body } = await request(app)
        .post("/calendars")
        .send({
          url: `http://127.0.0.1:${port}/${TEST_FEED_PATH}/${name}.ics`,
          schoolName: "Test school",
          name: "Test programme",
          customData: null,
        })
        .expect(201)
      return body.token
    }

    const select = (name: string, version: TestFeedVersion) =>
      request(app)
        .put(`/${TEST_FEED_PATH}/${name}/version/${version}`)
        .expect(200)

    const refresh = (token: string) =>
      request(app)
        .post("/calendars/sync")
        .send({ tokens: [token] })

    /** What the activity screen of the phone reads, newest first. */
    const activityOf = async (token: string): Promise<CalendarChangeGet[]> => {
      const { body } = await request(app)
        .post("/v1/calendar-logs/search")
        .send({ tokens: [token], limit: 50 })
        .expect(200)
      return body.items.map(
        (item: { calendarChange: CalendarChangeGet }) => item.calendarChange,
      )
    }

    const physics = expect.objectContaining({ title: "Physique TD" })

    it("alerts for nothing but the class that really changed", async () => {
      const token = await importFeed("alice")

      await select("alice", "renumbered")
      await refresh(token)
      expect(await activityOf(token)).toEqual([])

      await select("alice", "moved")
      await refresh(token)
      const [moved, ...others] = await activityOf(token)
      expect(others).toEqual([])
      expect(moved).toEqual({
        oldItems: [],
        newItems: [],
        changedItems: [{ previousItem: physics, newItem: physics }],
      })
      const { previousItem, newItem } = moved.changedItems[0]
      expect(
        new Date(newItem.startsAt).getTime() -
          new Date(previousItem.startsAt).getTime(),
      ).toBe(5 * 3_600_000)

      await select("alice", "first")
      await refresh(token)
      await select("alice", "renamed")
      await refresh(token)
      expect((await activityOf(token))[0]).toEqual({
        oldItems: [],
        newItems: [],
        changedItems: [
          {
            previousItem: physics,
            newItem: expect.objectContaining({
              title: "Travaux dirigés de physique",
            }),
          },
        ],
      })

      await select("alice", "first")
      await refresh(token)
      await select("alice", "cancelled")
      await refresh(token)
      expect((await activityOf(token))[0]).toEqual({
        oldItems: [physics],
        newItems: [],
        changedItems: [],
      })

      await select("alice", "back")
      await refresh(token)
      expect((await activityOf(token))[0]).toEqual({
        oldItems: [],
        newItems: [physics],
        changedItems: [],
      })
    })

    it("keeps one version per feed name", async () => {
      const alice = await importFeed("alice-2")
      const bob = await importFeed("bob-2")

      const { body } = await select("alice-2", "cancelled")
      expect(body).toEqual({
        name: "alice-2",
        version: "cancelled",
        calendarsToRefresh: 1,
      })
      await refresh(alice)
      await refresh(bob)

      expect(await activityOf(alice)).toHaveLength(1)
      expect(await activityOf(bob)).toEqual([])
      const feed = await request(app).get(`/${TEST_FEED_PATH}/bob-2.ics`)
      expect(parseIcal(feed.text)).toHaveLength(36)
    })

    it("counts only the calendars that import this feed from this server", async () => {
      const { port } = app.getHttpServer().address() as AddressInfo
      const url = `http://127.0.0.1:${port}/${TEST_FEED_PATH}/carol.ics`
      const others = [
        url.replace("127.0.0.1", "school.example"),
        url.replace(`:${port}`, `:${port + 1}`),
        url.replace("__e2e", "a-e2e"),
        `https://school.example/?next=${url}`,
      ]
      for (const other of [url, ...others]) {
        await calendarFactory().create({ url: other })
      }

      const { body } = await select("carol", "moved")

      expect(body.calendarsToRefresh).toBe(1)
    })

    it("refuses an unknown version and a bad name", async () => {
      await request(app)
        .put(`/${TEST_FEED_PATH}/alice/version/unknown`)
        .expect(400)
      await request(app).get(`/${TEST_FEED_PATH}/A%25.ics`).expect(400)
    })
  })
})
