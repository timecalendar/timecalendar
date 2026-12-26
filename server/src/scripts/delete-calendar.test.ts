import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { CalendarSubject } from "modules/subject/models/calendar-subject.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

import { deleteCalendarOnRequest } from "./delete-calendar"

describe("deleteCalendarOnRequest", () => {
  let dataSource: DataSource
  let calendar: Calendar

  beforeAll(async () => {
    dataSource = (await createTestApp({})).get(DataSource)
  })

  beforeEach(async () => {
    calendar = await calendarFactory().create({
      lastAccessedAt: new Date("2026-11-02T10:00:00Z"),
    })
  })

  const run = async (...answers: (string | (() => Promise<string>))[]) => {
    const screen: string[] = []
    const answer = async (question: string) => {
      screen.push(question)
      const reply = answers.shift()
      const next = typeof reply === "function" ? await reply() : reply
      if (next === undefined) throw new Error("One question too many")
      return next
    }
    const deleted = await deleteCalendarOnRequest(dataSource, {
      ask: async (question) => {
        const typed = await answer(question)
        screen.push(typed)
        return typed
      },
      askHidden: answer,
      print: (line) => screen.push(line),
    })
    return { deleted, output: screen.join("\n") }
  }

  const exists = ({ id }: Calendar) =>
    dataSource.getRepository(Calendar).existsBy({ id })

  it("deletes the calendar and all that belongs to it, and nothing else", async () => {
    const other = await calendarFactory().create()
    await dataSource
      .getRepository(CalendarSubject)
      .save({ calendar, subjects: [] })
    await dataSource.getRepository(CalendarLog).save({
      calendar,
      calendarChange: { oldItems: [], newItems: [], changedItems: [] },
    })
    const subscription = await notificationSubscriptionFactory()
      .withCalendars([calendar, other])
      .create()

    const { deleted } = await run(` ${calendar.token} `, "delete")

    expect(deleted).toBe(true)
    expect(await exists(calendar)).toBe(false)
    expect(await exists(other)).toBe(true)
    expect(await dataSource.getRepository(CalendarContent).count()).toBe(1)
    expect(await dataSource.getRepository(CalendarSubject).count()).toBe(0)
    expect(await dataSource.getRepository(CalendarLog).count()).toBe(0)
    const links = await dataSource.query(
      `SELECT "calendarId" FROM "calendar_notification_subscription" WHERE "notificationSubscriptionId" = $1`,
      [subscription.id],
    )
    expect(links).toEqual([{ calendarId: other.id }])
  })

  it("finds the calendar by its id, which the contact form sends", async () => {
    const other = await calendarFactory().create()

    const { deleted } = await run(calendar.id, "delete")

    expect(deleted).toBe(true)
    expect(await exists(calendar)).toBe(false)
    expect(await exists(other)).toBe(true)
  })

  it("accepts only a whole token or a whole id, and one at a time", async () => {
    const other = await calendarFactory().create()

    for (const partial of [
      calendar.token.slice(0, -1),
      calendar.id.slice(0, -1),
      "%",
      `${calendar.id},${other.id}`,
      `${calendar.id} ${other.id}`,
    ]) {
      expect((await run(partial)).deleted).toBe(false)
    }

    expect(await exists(calendar)).toBe(true)
    expect(await exists(other)).toBe(true)
  })

  describe("when accounts hold the calendar", () => {
    const hold = async (subject: string, deletedAt: Date | null = null) => {
      const account = await dataSource
        .getRepository(Account)
        .save({ issuer: "login", subject })
      await dataSource.getRepository(AccountCalendar).save({
        accountId: account.id,
        subscriptionId: "c1",
        calendarId: calendar.id,
        addressKey: "hash",
        deletedAt,
      })
      return account
    }
    const links = () => dataSource.getRepository(AccountCalendar).count()

    it("refuses before it asks to confirm", async () => {
      await hold("somebody")

      const { deleted, output } = await run(calendar.token)

      expect(deleted).toBe(false)
      expect(output).toContain("An account still holds this calendar.")
      expect(await exists(calendar)).toBe(true)
      expect(await links()).toBe(1)
    })

    it("does not count an account that removed it", async () => {
      await hold("somebody", new Date())

      expect((await run(calendar.token, "delete")).deleted).toBe(true)
      expect(await exists(calendar)).toBe(false)
    })

    it("refuses when an account takes it before the answer", async () => {
      const { deleted, output } = await run(calendar.token, async () => {
        await hold("somebody")
        return "delete"
      })

      expect(deleted).toBe(false)
      expect(output).toContain("Nothing was deleted.")
      expect(await exists(calendar)).toBe(true)
      expect(await links()).toBe(1)
    })

    it("deletes it once the last account that held it is gone", async () => {
      const asker = await hold("asker")
      const other = await hold("other")
      const accounts = dataSource.getRepository(Account)

      await accounts.delete({ id: asker.id })
      expect((await run(calendar.id)).deleted).toBe(false)

      await accounts.delete({ id: other.id })
      expect((await run(calendar.id, "delete")).deleted).toBe(true)
      expect(await exists(calendar)).toBe(false)
    })
  })

  it("deletes nothing when two calendars have the same token", async () => {
    const twin = await calendarFactory().create({ token: calendar.token })

    const { deleted, output } = await run(calendar.token)

    expect(deleted).toBe(false)
    expect(output).toContain("Nothing was deleted.")
    expect(await exists(calendar)).toBe(true)
    expect(await exists(twin)).toBe(true)
  })

  it("shows when the calendar was last opened before it asks to confirm", async () => {
    const { output } = await run(calendar.token, "no")

    expect(output.indexOf("Last opened on: 2026-11-02")).toBeGreaterThan(-1)
    expect(output.indexOf("Last opened on")).toBeLessThan(
      output.indexOf('Type "delete"'),
    )
  })

  it("says so when the calendar was never opened", async () => {
    const neverOpened = await calendarFactory().create({ lastAccessedAt: null })

    const { output } = await run(neverOpened.token, "no")

    expect(output).toContain("Last opened on: never")
  })

  it.each(["", "y", "yes", "DELETE"])(
    "deletes nothing when the confirmation is %p",
    async (answer) => {
      const { deleted, output } = await run(calendar.token, answer)

      expect(deleted).toBe(false)
      expect(output).toContain("Nothing was deleted.")
      expect(await exists(calendar)).toBe(true)
    },
  )

  it.each(["", "   ", "unknown-token"])(
    "deletes nothing, and asks nothing more, for the token %p",
    async (token) => {
      const { deleted } = await run(token)

      expect(deleted).toBe(false)
      expect(await exists(calendar)).toBe(true)
    },
  )

  it("never shows the token, the id, the name or the address of the calendar", async () => {
    const { output } = await run(calendar.token, "delete")

    expect(output).not.toContain(calendar.token)
    expect(output).not.toContain(calendar.id)
    expect(output).not.toContain(calendar.name)
    expect(output).not.toContain(calendar.schoolName)
    expect(output).not.toContain(calendar.url)
  })
})
