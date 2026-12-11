import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { CalendarModule } from "modules/calendar/calendar.module"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarService } from "modules/calendar/services/calendar.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { CalendarSubject } from "modules/subject/models/calendar-subject.entity"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("CalendarV1Controller", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  let calendar: Calendar

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarModule] })
    dataSource = app.get(DataSource)
  })

  beforeEach(async () => {
    calendar = await calendarFactory().create()
  })

  const rename = (token: string, body: object) =>
    request(app).patch(`/v1/calendars/${token}`).send(body)

  const findCalendar = (id: string) =>
    dataSource.getRepository(Calendar).findOneByOrFail({ id })

  describe("PATCH /v1/calendars/:token", () => {
    it("renames a calendar and returns its public representation", async () => {
      const { body } = await rename(calendar.token, {
        name: "Renamed",
      }).expect(200)

      expect(body).toMatchObject({
        id: calendar.id,
        token: calendar.token,
        name: "Renamed",
        schoolName: "My School",
      })
      expect((await findCalendar(calendar.id)).name).toBe("Renamed")
    })

    it.each([
      ["trims the submitted name", "   Renamed   ", "Renamed"],
      ["clears the name with an empty string", "", ""],
      ["clears the name with whitespace only", "   ", ""],
      [
        "accepts 100 characters surrounded by whitespace",
        `  ${"a".repeat(100)}  `,
        "a".repeat(100),
      ],
    ])("%s", async (_case, sent, stored) => {
      const { body } = await rename(calendar.token, { name: sent }).expect(200)

      expect(body.name).toBe(stored)
      expect((await findCalendar(calendar.id)).name).toBe(stored)
    })

    it.each([
      ["a missing name", {}],
      ["a non-string name", { name: 42 }],
      [
        "a name longer than 100 characters once trimmed",
        { name: `  ${"a".repeat(101)}  ` },
      ],
    ])(
      "rejects %s and leaves the stored name untouched",
      async (_case, sent) => {
        await rename(calendar.token, sent).expect(400)

        expect((await findCalendar(calendar.id)).name).toBe("My Calendar")
      },
    )

    it("accepts duplicate names across calendars, last write wins", async () => {
      const second = await calendarFactory().create()

      await rename(calendar.token, { name: "Same name" }).expect(200)
      await rename(second.token, { name: "Same name" }).expect(200)

      expect((await findCalendar(calendar.id)).name).toBe("Same name")
      expect((await findCalendar(second.id)).name).toBe("Same name")
    })

    it("returns 404 for an unknown token without disclosing calendar data", async () => {
      const { body } = await rename("unknown-token", {
        name: "Renamed",
      }).expect(404)

      const serialized = JSON.stringify(body)
      expect(serialized).not.toContain(calendar.id)
      expect(serialized).not.toContain(calendar.token)
      expect(serialized).not.toContain("My Calendar")
      expect(serialized).not.toContain("My School")
      expect(body).not.toHaveProperty("id")
      expect(body).not.toHaveProperty("token")
      expect(body).not.toHaveProperty("name")
      expect(body).not.toHaveProperty("schoolName")
      expect(body).not.toHaveProperty("createdAt")

      // The lookup precedes the update, so an unknown token writes nothing.
      expect((await findCalendar(calendar.id)).name).toBe("My Calendar")
    })

    it("preserves lastUpdatedAt while advancing updatedAt", async () => {
      const before = await findCalendar(calendar.id)

      const { body } = await rename(calendar.token, {
        name: "Renamed",
      }).expect(200)

      const after = await findCalendar(calendar.id)
      expect(after.lastUpdatedAt).toEqual(before.lastUpdatedAt)
      expect(after.updatedAt.getTime()).toBeGreaterThan(
        before.updatedAt.getTime(),
      )
      expect(body.lastUpdatedAt).toBe(before.lastUpdatedAt.toISOString())
    })
  })

  it("leaves the unversioned read route untouched", async () => {
    await rename(calendar.token, { name: "Renamed" }).expect(200)

    const { body } = await request(app)
      .get(`/calendars/by-token/${calendar.token}`)
      .expect(200)

    expect(body.name).toBe("Renamed")
  })

  describe("POST /v1/calendars/delete", () => {
    it("hard-deletes the calendar, cascades related rows, and evicts caches", async () => {
      const otherCalendar = await calendarFactory().create()

      await dataSource.getRepository(CalendarSubject).save({
        calendar,
        subjects: [{ name: "maths", color: "#ff0000" }],
      })
      await dataSource.getRepository(CalendarLog).save({
        calendar,
        calendarChange: {
          oldItems: [],
          newItems: [],
          changedItems: [],
        },
      })
      const subscription = await notificationSubscriptionFactory()
        .withCalendars([calendar, otherCalendar])
        .create()

      // Warm the serialized caches before deletion
      const calendarService = app.get(CalendarService)
      await calendarService.findCalendarsForPublicSerialized([calendar.token])
      await calendarService.findCalendarsForPublicSerialized([
        calendar.token,
        otherCalendar.token,
      ])

      await request(app)
        .post("/v1/calendars/delete")
        .send({ token: calendar.token })
        .expect(204)

      expect(
        await dataSource
          .getRepository(Calendar)
          .findOne({ where: { id: calendar.id }, withDeleted: true }),
      ).toBeNull()
      expect(
        await dataSource
          .getRepository(CalendarContent)
          .count({ where: { calendar: { id: calendar.id } } }),
      ).toBe(0)
      expect(
        await dataSource
          .getRepository(CalendarSubject)
          .count({ where: { calendar: { id: calendar.id } } }),
      ).toBe(0)
      expect(
        await dataSource
          .getRepository(CalendarLog)
          .count({ where: { calendar: { id: calendar.id } } }),
      ).toBe(0)

      // Other calendar and the subscription's link to it survive
      expect(
        await dataSource
          .getRepository(Calendar)
          .findOneBy({ id: otherCalendar.id }),
      ).not.toBeNull()
      const joinRows: { calendarId: string }[] = await dataSource.query(
        `SELECT "calendarId" FROM "calendar_notification_subscription" WHERE "notificationSubscriptionId" = $1`,
        [subscription.id],
      )
      expect(joinRows.map((r) => r.calendarId)).toEqual([otherCalendar.id])

      // Serialized sync no longer returns the deleted calendar
      const afterPayload =
        await calendarService.findCalendarsForPublicSerialized([
          calendar.token,
          otherCalendar.token,
        ])
      const parsed = JSON.parse(afterPayload.body.toString("utf8")) as Array<{
        calendar: { id: string }
      }>
      expect(parsed.map((c) => c.calendar.id)).toEqual([otherCalendar.id])
    })

    it("is idempotent and returns 204 for an unknown token", async () => {
      await request(app)
        .post("/v1/calendars/delete")
        .send({ token: "unknown-token" })
        .expect(204)

      // Existing calendar is untouched
      expect(await findCalendar(calendar.id)).toBeDefined()
    })

    it.each([
      ["missing token", {}],
      ["empty token", { token: "" }],
      ["non-string token", { token: 123 }],
    ])("rejects %s with 400", async (_label, payload) => {
      await request(app).post("/v1/calendars/delete").send(payload).expect(400)
    })
  })
})
