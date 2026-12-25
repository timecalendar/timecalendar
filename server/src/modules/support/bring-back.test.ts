import { subDays, subHours } from "date-fns"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import type { Calendar } from "modules/calendar/models/calendar.entity"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"
import { referenceOf } from "modules/support/deleted-items"
import {
  calendarChange,
  eventChange,
  readState,
} from "test-utils/sync/sync-state"
import { createRealDevice, SupportApp } from "test-utils/support/support-app"

const HOUR = 3_600_000

describe("bringing back what a student deleted", () => {
  const test = new SupportApp()
  let student: { id: string; subject: string }
  /** The requests of these tests are two hours old and more. */
  let now: Date

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    student = await test.addStudent()
    now = subHours(new Date(), 2)
  })

  let ids = 0
  const newId = () => `change-${++ids}`
  const send = (...changes: unknown[]) => test.sync(student, changes, { now })
  const remove = (kind: string, record: string) => ({
    ...eventChange(newId(), record),
    kind,
    set: undefined,
    delete: true,
  })
  const task = (record: string, event: string) => ({
    ...eventChange(newId(), record),
    kind: "task",
    set: {
      owner: { personalEvent: event },
      text: `Lire ${record}`,
      done: false,
      position: "a0",
    },
  })
  const event = (record: string) => eventChange(newId(), record)
  const add = (record: string, { token }: Calendar) =>
    calendarChange(newId(), record, token)
  /** As deleted-items gives it now. */
  const nameOf = async (kind: string, recordId: string) => {
    const [{ version, deletedAt }] = await test.db.query(
      `SELECT "version", "deletedAt" FROM "sync_record"
       WHERE "accountId" = $1 AND "kind" = $2 AND "recordId" = $3`,
      [student.id, kind, recordId],
    )
    return referenceOf(student.id, {
      kind,
      recordId,
      version: Number(version),
      // Some tests name an item that is not deleted.
      deletedAt: deletedAt ?? new Date(0),
    })
  }
  const bringBack = (...items: string[]) =>
    test.change(
      "bring-back",
      student.id,
      ...items.flatMap((item) => ["--item", item]),
    )
  /** The live items, and the check of the counters of the account. */
  const live = async () => {
    const { records } = await readState(test.db, student.id, new Date())
    return records.flatMap((one) => (one.deleted ? [] : one.record)).sort()
  }
  const links = () =>
    test.db.query(
      `SELECT "subscriptionId", "deletedAt" IS NULL AS "isLive" FROM "account_calendar" ORDER BY 1`,
    )

  it("gives back an event with the tasks that went with it, to every device", async () => {
    const device = await createRealDevice(test, student)
    await send(
      event("e1"),
      task("t1", "e1"),
      task("t2", "e1"),
      task("t3", "e1"),
    )
    await send(event("e2"), task("t4", "e2"))
    await send(remove("task", "t2"))
    await send(remove("personalEvent", "e1"))
    expect(await device.sync()).toBe("upToDate")
    expect((await device.read()).records).toHaveLength(2)

    const list = await test.run(["deleted-items", "--account", student.id])
    expect(list.output).toContain(
      `${await nameOf("personalEvent", "e1")}, personalEvent, deleted`,
    )
    expect(list.output).toContain(
      "2 tasks went with it, 1 tasks of it were deleted apart",
    )
    expect(list.output).toContain("Items that can come back: 4")

    const before = await live()
    const preview = await test.run([
      "bring-back",
      "--account",
      student.id,
      "--item",
      await nameOf("personalEvent", "e1"),
    ])
    expect(preview.output).toContain("Brings back 3 items")
    expect(preview.output).toContain("1 other deleted tasks")
    expect(await live()).toEqual(before)

    const done = await bringBack(await nameOf("personalEvent", "e1"))
    expect(done).toMatchObject({ code: 0 })
    expect(done.output).toContain("Items brought back: 3")
    expect(await live()).toEqual(["e1", "e2", "t1", "t3", "t4"])

    expect(await device.sync()).toBe("upToDate")
    const { records } = await device.read()
    expect(records.map(({ record }) => record).sort()).toEqual(await live())
    expect(records.find(({ record }) => record === "t1")?.fields.text).toBe(
      "Lire t1",
    )

    // Now its event is there, the operator can name the last one.
    expect(await bringBack(await nameOf("task", "t2"))).toMatchObject({
      code: 0,
    })
    expect(await live()).toContain("t2")
  })

  it("keeps the event on the device that deleted it", async () => {
    await send(event("e1"), task("t1", "e1"))
    const device = await createRealDevice(test, student)
    await device.sync()
    await device.save([{ do: "delete", kind: "personalEvent", record: "e1" }])
    await device.sync()
    expect(await live()).toEqual([])

    await bringBack(await nameOf("personalEvent", "e1"))
    await device.sync()
    expect((await device.read()).records).toHaveLength(2)
    // The next edit is accepted as usual.
    await device.save([
      {
        do: "change",
        kind: "personalEvent",
        record: "e1",
        fields: { title: "Piscine" },
      },
    ])
    await device.sync()
    const { records } = await readState(test.db, student.id, new Date())
    expect(
      records.find(({ record }) => record === "e1")?.fields?.title,
    ).toMatchObject({
      value: "Piscine",
    })
  })

  it("refuses a task whose event stays deleted", async () => {
    await send(event("e1"), task("t1", "e1"))
    await send(remove("task", "t1"))
    await send(remove("personalEvent", "e1"))
    const { code, output } = await bringBack(await nameOf("task", "t1"))
    expect(code).toBe(1)
    expect(output).toContain("bring the event back with it")
    expect(await live()).toEqual([])
    const both = [
      await nameOf("task", "t1"),
      await nameOf("personalEvent", "e1"),
    ]
    expect(await bringBack(...both)).toMatchObject({ code: 0 })
    expect(await live()).toEqual(["e1", "t1"])
  })

  it("does nothing when it is sent again after another deletion", async () => {
    await send(event("e1"))
    await send(remove("personalEvent", "e1"))
    const first = await nameOf("personalEvent", "e1")
    expect(await bringBack(first)).toMatchObject({ code: 0 })
    // Support saw no answer. Since then the student deleted it on purpose.
    await send(remove("personalEvent", "e1"))

    const again = await bringBack(first)
    expect(again.code).toBe(1)
    expect(again.output).toContain("names no item that can come back")
    expect(await live()).toEqual([])
    expect(await bringBack(await nameOf("personalEvent", "e1"))).toMatchObject({
      code: 0,
    })
  })

  it("does nothing after a restore that gave the same version to another deletion", async () => {
    await send(event("e1"))
    const [copy] = await test.db.query(`SELECT * FROM "account"`)
    const [item] = await test.db.query(`SELECT * FROM "sync_record"`)
    await send(remove("personalEvent", "e1"))
    const before = await nameOf("personalEvent", "e1")

    // The copy, in which the event is live. The student deletes it again.
    await test.db.query(`DELETE FROM "sync_accepted"`)
    await test.db.query(
      `UPDATE "account" SET "version" = $1, "liveRecords" = $2, "storedBytes" = $3`,
      [copy.version, copy.liveRecords, copy.storedBytes],
    )
    await test.db.query(
      `UPDATE "sync_record" SET "version" = $1, "deletedAt" = NULL, "discarded" = NULL`,
      [item.version],
    )
    now = subHours(new Date(), 1)
    await send(remove("personalEvent", "e1"))

    expect(await bringBack(before)).toMatchObject({ code: 1 })
    expect(await live()).toEqual([])
  })

  it("gives back a calendar with its link", async () => {
    const calendar = await calendarFactory().create()
    await send(add("c1", calendar))
    await send(remove("calendar", "c1"))
    expect(await links()).toEqual([{ subscriptionId: "c1", isLive: false }])

    expect(await bringBack(await nameOf("calendar", "c1"))).toMatchObject({
      code: 0,
    })
    expect(await links()).toEqual([{ subscriptionId: "c1", isLive: true }])
    const { records } = await test.sync(student, [], { position: 2 })
    expect(records).toMatchObject([
      {
        record: "c1",
        calendar: { id: calendar.id },
        fields: { name: "Mon L3" },
      },
    ])
  })

  it("refuses a calendar that was added again since", async () => {
    const calendar = await calendarFactory().create()
    await send(add("c1", calendar), event("e1"))
    await send(remove("calendar", "c1"), remove("personalEvent", "e1"))
    await send(add("c2", calendar))
    const { code, output } = await bringBack(
      await nameOf("personalEvent", "e1"),
      await nameOf("calendar", "c1"),
    )
    expect(code).toBe(1)
    expect(output).toContain("already added this calendar again")
    // All or nothing.
    expect(await live()).toEqual(["c2"])
  })

  it.each([
    ["erased", `DELETE FROM "calendar"`],
    ["marked as deleted", `UPDATE "calendar" SET "deletedAt" = now()`],
  ])(
    "gives back a calendar that the server has %s, to be added again",
    async (_, sql) => {
      await send(add("c1", await calendarFactory().create()))
      await send(remove("calendar", "c1"))
      await test.db.query(sql)

      const { code, output } = await bringBack(await nameOf("calendar", "c1"))
      expect(code).toBe(0)
      expect(output).toContain("no longer has: 1")
      const { records } = await test.sync(student, [], { position: 2 })
      expect(records).toMatchObject([{ record: "c1", calendar: null }])

      // "Add it again", as the apps do.
      const again = await calendarFactory().create()
      const { results } = await test.sync(student, [add("c1", again)], {
        position: 3,
      })
      expect(results).toMatchObject([{ status: "ok" }])
      expect(await links()).toEqual([{ subscriptionId: "c1", isLive: true }])
    },
  )

  it("refuses what is too old, unknown, merged or not deleted", async () => {
    const calendar = await calendarFactory().create()
    await send(
      event("old"),
      event("live"),
      add("c1", calendar),
      add("c2", calendar),
      remove("personalEvent", "never-seen"),
    )
    now = subDays(new Date(), 30)
    await send(remove("personalEvent", "old"))
    const references = [
      await nameOf("personalEvent", "old"),
      await nameOf("personalEvent", "live"),
      await nameOf("personalEvent", "never-seen"),
      await nameOf("calendar", "c2"),
      "0123456789ab",
    ]
    const refuseAll = async () => {
      for (const reference of references) {
        const { code, output } = await bringBack(reference)
        expect(code).toBe(1)
        expect(output).toContain("names no item that can come back")
      }
      expect(await live()).toEqual(["c1", "live"])
    }
    await refuseAll()
    await test.app.get(SyncCleanupService).run()
    await refuseAll()
    const list = await test.run(["deleted-items", "--account", student.id])
    expect(list.output).toBe("Items that can come back: 0")
  })

  it("refuses what would go above a limit of the account", async () => {
    await send(event("e1"))
    await send(remove("personalEvent", "e1"))
    await test.db.query(`UPDATE "account" SET "liveRecords" = 10000`)
    const full = await bringBack(await nameOf("personalEvent", "e1"))
    expect(full.output).toContain("The account is full")
    await test.db.query(`UPDATE "account" SET "liveRecords" = 0`)

    const calendars = await Promise.all(
      Array.from({ length: 31 }, (_, index) =>
        calendarFactory().create({ url: `https://example.test/${index}.ics` }),
      ),
    )
    await send(add("c0", calendars[0]))
    await send(remove("calendar", "c0"))
    await send(
      ...calendars.slice(1).map((one, index) => add(`c${index + 1}`, one)),
    )
    const many = await bringBack(await nameOf("calendar", "c0"))
    expect(many.output).toContain("more than 30 calendars")
    expect(await live()).toHaveLength(30)
  })

  it("waits for a sync that holds the account", async () => {
    await send(event("e1"))
    await send(remove("personalEvent", "e1"))
    const reference = await nameOf("personalEvent", "e1")
    const runner = test.db.createQueryRunner()
    await runner.startTransaction()
    // What that sync gives out: the command must count from there.
    const [[{ version }]] = await runner.query(
      `UPDATE "account" SET "version" = "version" + 10 RETURNING "version"`,
    )
    let isDone = false
    const command = bringBack(reference).then((run) => {
      isDone = true
      return run
    })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(isDone).toBe(false)
    await runner.commitTransaction()
    await runner.release()
    expect(await command).toMatchObject({ code: 0 })
    expect(+now).toBeLessThan(Date.now() - HOUR)
    expect(await live()).toEqual(["e1"])
    expect(
      await test.db.query(
        `SELECT "account"."version" AS "account", "sync_record"."version" AS "item"
         FROM "account" JOIN "sync_record" ON "accountId" = "account"."id"`,
      ),
    ).toEqual([
      { account: `${Number(version) + 1}`, item: `${Number(version) + 1}` },
    ])
  })
})
