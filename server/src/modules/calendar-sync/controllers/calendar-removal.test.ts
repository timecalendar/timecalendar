import { NestExpressApplication } from "@nestjs/platform-express"
import { subDays } from "date-fns"
import request from "lib/supertest"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataRetentionModule } from "modules/data-retention/data-retention.module"
import { DataRetentionService } from "modules/data-retention/services/data-retention.service"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

/**
 * Several devices can hold the same calendar, and the server cannot know them.
 * So a removal on one device changes nothing for the others, and only a year
 * without an opening deletes the calendar.
 */
describe("a calendar removed on one device", () => {
  let app: NestExpressApplication
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({
      imports: [CalendarSyncModule, DataRetentionModule],
    })
    dataSource = app.get(DataSource)
  })

  const openedDaysAgo = (days: number) =>
    calendarFactory()
      .transient({ events: [calendarEventFactory.build({ uid: "class-1" })] })
      .create({ lastAccessedAt: subDays(new Date(), days) })

  const removeOnOneDevice = ({ token }: Calendar) =>
    request(app).post("/v1/calendars/delete").send({ token }).expect(204)

  // The phone, the website and the Flutter app all refresh with this route.
  const openOnAnotherDevice = ({ token }: Calendar) =>
    request(app)
      .post("/calendars/sync")
      .send({ tokens: [token] })
      .expect(201)

  const openWithStatuses = ({ token }: Calendar) =>
    request(app)
      .post("/v1/calendars/sync")
      .send({ tokens: [token] })
      .expect(200)

  const runDailyJob = () => app.get(DataRetentionService).runAll()

  const exists = ({ id }: Calendar) =>
    dataSource.getRepository(Calendar).existsBy({ id })

  it("opens on another device, with its classes", async () => {
    const calendar = await openedDaysAgo(1)
    await removeOnOneDevice(calendar)
    await removeOnOneDevice(calendar)

    const old = await openOnAnotherDevice(calendar)
    const { body } = await openWithStatuses(calendar)

    expect(old.body).toHaveLength(1)
    expect(old.body[0].calendar.token).toBe(calendar.token)
    expect(old.body[0].events[0].uid).toBe("class-1")
    expect(body.calendars).toEqual(old.body)
    expect(body.statuses).toEqual([{ token: calendar.token, status: "found" }])
  })

  describe.each([
    ["was never removed", async () => undefined],
    ["was removed on one device", removeOnOneDevice],
  ])("and the daily job, when the calendar %s", (_case, removeOrNot) => {
    it("keeps it up to 365 days without an opening", async () => {
      const calendar = await openedDaysAgo(364)
      await removeOrNot(calendar)

      await runDailyJob()

      expect(await exists(calendar)).toBe(true)
    })

    it("deletes it after 365 days without an opening", async () => {
      const calendar = await openedDaysAgo(366)
      await removeOrNot(calendar)

      await runDailyJob()

      expect(await exists(calendar)).toBe(false)
      const { body } = await openWithStatuses(calendar)
      expect(body.statuses).toEqual([
        { token: calendar.token, status: "not_found" },
      ])
    })

    it.each([
      ["POST /calendars/sync", openOnAnotherDevice],
      ["POST /v1/calendars/sync", openWithStatuses],
    ])("starts the year again after %s", async (_route, open) => {
      const calendar = await openedDaysAgo(366)
      await removeOrNot(calendar)
      await open(calendar)

      await runDailyJob()

      expect(await exists(calendar)).toBe(true)
    })
  })
})
