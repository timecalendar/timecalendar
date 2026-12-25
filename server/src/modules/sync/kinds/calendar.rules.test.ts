import { randomUUID } from "node:crypto"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { schoolFactory } from "modules/school/factories/school.factory"
import { School } from "modules/school/models/school.entity"
import { Account } from "modules/account/models/account.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { SyncService } from "modules/sync/engine/sync.service"
import { sizeOf } from "modules/sync/engine/sync-item"
import { EDITED_ACCOUNT_BYTES } from "modules/sync/engine/sync-work"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import {
  calendarChange,
  createAccount,
  eventChange,
  personOf,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { DataSource, type EntityManager, IsNull } from "typeorm"

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000)

const URL = "https://ade.example.test/ics?resources=12"

describe("the calendars of an account", () => {
  let service: SyncService
  let dataSource: DataSource
  let manager: EntityManager
  let alice: TestAccount

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    service = module.get(SyncService)
    dataSource = module.get(DataSource)
    manager = dataSource.manager
  })

  beforeEach(async () => {
    alice = await createAccount(dataSource)
  })

  afterEach(() => jest.restoreAllMocks())

  const send = (changes: unknown[], account = alice, position = 0) =>
    service.sync(
      personOf(account.subject),
      requestOf(account, changes, position),
    )

  const resultsOf = async (changes: unknown[], account = alice) =>
    (await send(changes, account)).results

  /** Each import of a link makes a calendar of its own. */
  const importLink = (changed: Partial<Calendar> = {}) =>
    calendarFactory().create({ url: URL, ...changed })

  const deletion = (id: string, record: string, seen = 0) => ({
    id,
    kind: "calendar",
    record,
    at: new Date().toISOString(),
    seen,
    delete: true,
  })

  const refused = (id: string, reason: string) => ({
    id,
    status: "refused",
    refused: [{ field: null, reason }],
  })

  const liveLinks = (account = alice) =>
    manager.find(AccountCalendar, {
      where: { accountId: account.id, deletedAt: IsNull() },
      order: { subscriptionId: "ASC" },
    })

  it("shows the calendar of the server beside the name of the student", async () => {
    const school = await schoolFactory().create({ name: "Rennes" })
    const { id, token, lastUpdatedAt, createdAt } = await importLink({
      name: "The name of somebody else",
      school,
    })
    const { records } = await send([calendarChange("one", "mine", token)])

    expect(records).toEqual([
      {
        kind: "calendar",
        record: "mine",
        version: 1,
        fields: { name: "Mon L3", visible: true },
        calendar: {
          id,
          token,
          name: "The name of somebody else",
          schoolName: "Rennes",
          schoolId: school.id,
          lastUpdatedAt,
          createdAt,
        },
      },
    ])
  })

  it("answers a school that is absent with null", async () => {
    const { token } = await importLink()
    const [record] = (await send([calendarChange("one", "mine", token)]))
      .records
    expect(record).toMatchObject({
      calendar: { schoolId: null, schoolName: "My School" },
    })
  })

  it("stores the token nowhere, and the address nowhere", async () => {
    const { token, id } = await importLink()
    await send([calendarChange("one", "mine", token)])
    await send([calendarChange("two", "again", token)])

    const stored = JSON.stringify([
      await manager.find(SyncRecord),
      await manager.find(SyncAccepted),
      await manager.find(AccountCalendar),
      await manager.find(Account),
    ])
    expect(stored).toContain(id)
    expect(stored).not.toContain(token)
    expect(stored).not.toContain("ade.example.test")
  })

  describe("the calendar of a creation", () => {
    it("must exist", async () => {
      const deleted = await importLink()
      await manager.softDelete(Calendar, deleted.id)
      const removed = await importLink()
      await manager.delete(Calendar, removed.id)

      const results = await resultsOf([
        calendarChange("wrong", "one", "unknown"),
        calendarChange("deleted", "two", deleted.token),
        calendarChange("removed", "three", removed.token),
        calendarChange("nul", "four", "a\0b"),
        calendarChange("empty", "five", ""),
        eventChange("event", "event"),
      ])

      // The same answer for each one, and the rest continues.
      expect(results).toEqual([
        ...["wrong", "deleted", "removed", "nul", "empty"].map((id) =>
          refused(id, "calendar_not_found"),
        ),
        { id: "event", status: "ok", version: 1 },
      ])
      expect(await manager.count(AccountCalendar)).toBe(0)
    })

    it("must be named", async () => {
      const change = { ...calendarChange("one", "mine", ""), link: undefined }
      expect(await resultsOf([change])).toEqual([refused("one", "incomplete")])
    })

    it("may be in the account of somebody else, and nothing says so", async () => {
      const bob = await createAccount(dataSource, "bob")
      const { token } = await importLink()
      await send([calendarChange("one", "of-bob", token)], bob)

      const answer = await send([calendarChange("one", "mine", token)])
      expect(answer.results).toEqual([{ id: "one", status: "ok", version: 1 }])
      expect(JSON.stringify(answer)).not.toContain("of-bob")

      await send([deletion("two", "mine", 1)])
      expect(await liveLinks()).toEqual([])
      expect(await liveLinks(bob)).toHaveLength(1)
      const keys = (await manager.find(AccountCalendar)).map(
        ({ addressKey }) => addressKey,
      )
      expect(new Set(keys).size).toBe(2)
    })

    it("is not changed by the link of an edit while the server has it", async () => {
      const [first, other] = [
        await importLink(),
        await importLink({ url: `${URL}3` }),
      ]
      await send([calendarChange("one", "mine", first.token)])
      const [record] = (
        await send([calendarChange("two", "mine", other.token)])
      ).records
      expect(record).toMatchObject({ calendar: { id: first.id } })
      expect(await liveLinks()).toMatchObject([{ calendarId: first.id }])
    })
  })

  describe("the same calendar", () => {
    it("is one when it is added twice in one request", async () => {
      const [first, second] = [await importLink(), await importLink()]
      const { results, records } = await send([
        calendarChange("one", "a", first.token),
        calendarChange("two", "b", second.token, { color: "#0F766E" }),
        calendarChange("three", "c", first.token),
      ])
      expect(results).toEqual([
        { id: "one", status: "ok", version: 1 },
        {
          id: "two",
          status: "merged",
          into: "a",
          older: ["name", "visible"],
        },
        {
          id: "three",
          status: "merged",
          into: "a",
          older: ["name", "visible"],
        },
      ])
      expect(records).toEqual([
        expect.objectContaining({
          record: "a",
          fields: { name: "Mon L3", visible: true, color: "#0F766E" },
        }),
        expect.objectContaining({ record: "b", mergedInto: "a" }),
        expect.objectContaining({ record: "c", mergedInto: "a" }),
      ])
      expect(await liveLinks()).toMatchObject([
        { subscriptionId: "a", calendarId: first.id },
      ])
    })

    it("does not come back when its merged id is sent again a year after its removal", async () => {
      const [first, second] = [await importLink(), await importLink()]
      const merged = calendarChange("two", "b", second.token)
      await send([calendarChange("one", "a", first.token), merged])
      await send([deletion("three", "a", 3)])
      // The memory of the accepted changes ends after 180 days.
      await manager.delete(SyncAccepted, { accountId: alice.id })

      const { results, records, count } = await send(
        [merged, deletion("four", "b", 3)],
        alice,
        3,
      )
      expect(results).toEqual([
        { id: "two", status: "merged", into: "a" },
        { id: "four", status: "ok", version: 2 },
      ])
      expect(records).toEqual([
        expect.objectContaining({ record: "b", mergedInto: "a" }),
        expect.objectContaining({ record: "a", deleted: true }),
      ])
      expect(count).toBe(0)
      expect(await liveLinks()).toEqual([])
    })

    it("stays when its merged id is deleted", async () => {
      const [first, second] = [await importLink(), await importLink()]
      await send([
        calendarChange("one", "a", first.token),
        calendarChange("two", "b", second.token),
      ])
      await send([deletion("three", "b", 3)])
      expect(await liveLinks()).toMatchObject([{ subscriptionId: "a" }])
    })

    it("is a new one after a removal, in the same request too", async () => {
      const { token } = await importLink()
      await send([calendarChange("one", "a", token)])
      const results = await resultsOf([
        deletion("two", "a", 1),
        calendarChange("three", "b", token),
        deletion("four", "b", 0),
        calendarChange("five", "c", token),
      ])
      expect(results.map(({ status }) => status)).toEqual([
        "ok",
        "ok",
        "ok",
        "ok",
      ])
      expect(await liveLinks()).toMatchObject([{ subscriptionId: "c" }])
    })

    it("needs room for the marker of the merged id", async () => {
      const { token } = await importLink()
      await send([calendarChange("one", "a", token)])
      await manager.update(
        Account,
        { id: alice.id },
        { totalRecords: SYNC_LIMITS.allRecords },
      )
      expect(await resultsOf([calendarChange("two", "b", token)])).toEqual([
        refused("two", "account_full"),
      ])
    })
  })

  describe("the 31st calendar", () => {
    const addAll = async () => {
      const calendars = await calendarFactory().createList(
        SYNC_LIMITS.calendars + 1,
      )
      await Promise.all(
        calendars.map(({ id }, index) =>
          manager.update(Calendar, { id }, { url: `${URL}${index}` }),
        ),
      )
      const changes = calendars.map(({ token }, index) =>
        calendarChange(`change-${index}`, `calendar-${index}`, token),
      )
      return { calendars, changes, answer: await send(changes) }
    }

    it("is refused, until another one is removed", async () => {
      const { answer, changes, calendars } = await addAll()
      expect(answer.count).toBe(SYNC_LIMITS.calendars)
      const last = changes[SYNC_LIMITS.calendars]
      expect(answer.results[SYNC_LIMITS.calendars]).toEqual(
        refused(last.id, "too_many_calendars"),
      )

      // One that is already there takes no place, and an edit neither.
      expect(
        await resultsOf([
          calendarChange("same", "same", calendars[0].token),
          { ...changes[1], id: "edit", seen: 60, set: { name: "Anglais" } },
          last,
        ]),
      ).toMatchObject([
        { status: "merged", into: "calendar-0" },
        { status: "ok" },
        refused(last.id, "too_many_calendars"),
      ])

      expect(
        await resultsOf([deletion("remove", "calendar-3", 99), last]),
      ).toMatchObject([{ status: "ok" }, { id: last.id, status: "ok" }])
    })

    it("counts those whose calendar is gone", async () => {
      const { calendars, changes } = await addAll()
      await manager.delete(Calendar, { id: calendars[0].id })
      const last = changes[SYNC_LIMITS.calendars]
      expect(await resultsOf([last])).toEqual([
        refused(last.id, "too_many_calendars"),
      ])
    })

    it("asks one query for a page of 30 calendars", async () => {
      await addAll()
      const runners: jest.SpyInstance[] = []
      const { createQueryRunner } = dataSource
      jest
        .spyOn(dataSource, "createQueryRunner")
        .mockImplementation((...given) => {
          const runner = createQueryRunner.apply(dataSource, given)
          runners.push(jest.spyOn(runner, "query"))
          return runner
        })

      const { records } = await send([])
      const about = runners
        .flatMap(({ mock }) => mock.calls.map(([sql]) => String(sql)))
        .filter((sql) => sql.includes(`"calendar" c`))
      expect(records).toHaveLength(SYNC_LIMITS.calendars)
      expect(about).toHaveLength(1)
    })
  })

  describe("a calendar that support deleted", () => {
    it("is shown as gone, and the subscription can be removed and added again", async () => {
      const calendar = await importLink()
      await send([calendarChange("one", "a", calendar.token)])
      await manager.delete(Calendar, { id: calendar.id })

      const { records } = await send([])
      expect(records).toEqual([
        expect.objectContaining({ record: "a", calendar: null }),
      ])
      const { token } = await importLink()
      expect(
        await resultsOf([
          deletion("two", "a", 1),
          calendarChange("three", "b", token),
        ]),
      ).toMatchObject([{ status: "ok" }, { status: "ok" }])
    })
  })

  describe("a calendar that is added again", () => {
    /** Colour typed later than what the tests send, so it always stays. */
    const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString()

    /** A subscription whose calendar is gone, at version 1. */
    const addThenLose = async (
      record: string,
      { url = URL, isMarked = false, set = {} } = {},
    ) => {
      const { id, token } = await importLink({ url })
      await send([calendarChange(`add-${record}`, record, token, set)])
      await (isMarked
        ? manager.softDelete(Calendar, id)
        : manager.delete(Calendar, id))
    }

    /** What the apps send: one field, and the new token. */
    const again = (
      id: string,
      record: string,
      link: string,
      changed: object = {},
    ) => ({
      ...calendarChange(id, record, link),
      seen: 99,
      set: { visible: true },
      ...changed,
    })

    it.each([{ isMarked: false }, { isMarked: true }])(
      "takes the place of the one that is gone, marked as deleted: $isMarked",
      async ({ isMarked }) => {
        await addThenLose("a", { isMarked })
        const { id, token } = await importLink({ url: `${URL}3` })

        const { results, records, count } = await send([
          again("again", "a", token),
        ])
        expect(results).toEqual([{ id: "again", status: "ok", version: 2 }])
        expect(records).toMatchObject([
          { record: "a", fields: { name: "Mon L3" }, calendar: { id } },
        ])
        expect(count).toBe(1)
        expect(await liveLinks()).toMatchObject([
          { subscriptionId: "a", calendarId: id },
        ])
      },
    )

    it("gives a new version when every field of the change lost", async () => {
      await addThenLose("a")
      const { id, token } = await importLink()
      const repair = again("again", "a", token, { at: null, seen: 0 })

      const { results, records } = await send([repair], alice, 1)
      expect(results).toEqual([
        { id: "again", status: "ok", version: 2, older: ["visible"] },
      ])
      expect(records).toMatchObject([
        { record: "a", version: 2, calendar: { id } },
      ])
    })

    it("happens once when the change is sent twice", async () => {
      await addThenLose("a")
      const { token } = await importLink()
      const change = again("again", "a", token)
      const first = await send([change])
      const second = await send([change])
      expect(second).toEqual(first)
      expect(await liveLinks()).toHaveLength(1)
    })

    it("ignores the token of a calendar that does not exist", async () => {
      await addThenLose("a")
      const { records, results } = await send([
        again("again", "a", "unknown", { set: { name: "Mon année" } }),
      ])
      expect(results).toEqual([{ id: "again", status: "ok", version: 2 }])
      expect(records).toMatchObject([
        { fields: { name: "Mon année" }, calendar: null },
      ])
    })

    it("ignores a wrong token on a calendar that the server has", async () => {
      const { id, token } = await importLink()
      await send([calendarChange("one", "a", token)])
      const { records, results } = await send([again("two", "a", "unknown")])
      expect(results).toEqual([{ id: "two", status: "ok", version: 2 }])
      expect(records).toMatchObject([{ calendar: { id } }])
    })

    it("does nothing when no field of the change is good", async () => {
      await addThenLose("a")
      const { token } = await importLink()
      const results = await resultsOf([
        again("empty", "a", token, { set: {} }),
        again("wrong", "a", token, { set: { color: "red" } }),
      ])
      expect(results).toEqual([
        refused("empty", "invalid"),
        {
          id: "wrong",
          status: "refused",
          refused: [{ field: "color", reason: "invalid" }],
        },
      ])
      expect(await liveLinks()).toEqual([])
    })

    it("does not bring a removed subscription back", async () => {
      await addThenLose("a")
      const { token } = await importLink()
      expect(
        await resultsOf([
          deletion("remove", "a", 1),
          again("again", "a", token),
        ]),
      ).toMatchObject([{ status: "ok" }, { status: "gone" }])
      expect(await liveLinks()).toEqual([])
    })

    it("works in an account that is full, with 30 calendars", async () => {
      const calendars = await calendarFactory().createList(
        SYNC_LIMITS.calendars,
      )
      await Promise.all(
        calendars.map(({ id }, index) =>
          manager.update(Calendar, { id }, { url: `${URL}-${index}` }),
        ),
      )
      await send(
        calendars.map(({ token }, index) =>
          calendarChange(`change-${index}`, `calendar-${index}`, token),
        ),
      )
      await manager.delete(Calendar, { id: calendars[7].id })
      await manager.update(
        Account,
        { id: alice.id },
        {
          totalRecords: SYNC_LIMITS.allRecords,
          liveRecords: SYNC_LIMITS.liveRecords,
          storedBytes: SYNC_LIMITS.accountBytes,
        },
      )
      const { token } = await importLink()
      expect(
        await resultsOf([again("again", "calendar-7", token)]),
      ).toMatchObject([{ status: "ok" }])
      expect(await liveLinks()).toHaveLength(SYNC_LIMITS.calendars)
    })

    it("is merged when the account has the same one under another id", async () => {
      await addThenLose("lost", { set: { color: "#0F766E" } })
      const { id, token } = await importLink()
      await send([calendarChange("two", "kept", token, { name: "Le mien" })])

      const { results, records, count } = await send([
        again("again", "lost", token),
      ])
      expect(results).toEqual([
        { id: "again", status: "merged", into: "kept", older: ["visible"] },
      ])
      expect(records).toEqual([
        expect.objectContaining({
          record: "kept",
          // The colour that the account had stored, not one of the change.
          fields: { name: "Le mien", visible: true, color: "#0F766E" },
          calendar: expect.objectContaining({ id }),
        }),
        expect.objectContaining({ record: "lost", mergedInto: "kept" }),
      ])
      expect(count).toBe(1)
      expect(await liveLinks()).toMatchObject([{ subscriptionId: "kept" }])
    })

    it("gives the one that stays the value that won, not the one that lost", async () => {
      await addThenLose("lost")
      await send([
        again("paint", "lost", "", {
          at: inAnHour(),
          set: { color: "#0F766E" },
        }),
      ])
      const { token } = await importLink()
      await send([calendarChange("two", "kept", token)])

      const repair = { at: null, seen: 0, set: { color: "#FF0000" } }
      const { results, records } = await send([
        again("again", "lost", token, repair),
      ])
      expect(results).toEqual([
        { id: "again", status: "merged", into: "kept", older: ["color"] },
      ])
      expect(records[0]).toMatchObject({
        record: "kept",
        fields: { color: "#0F766E" },
      })
    })

    it("follows a chain of merges, one into the next", async () => {
      const [a, b] = [await importLink(), await importLink()]
      await send([
        calendarChange("one", "b", b.token),
        calendarChange("two", "a", a.token),
      ])
      await manager.delete(Calendar, { id: b.id })
      const other = await importLink({ url: `${URL}3` })
      await send([calendarChange("three", "c", other.token)])

      const { results, records, count } = await send([
        again("four", "b", other.token),
        again("late", "a", other.token),
      ])
      expect(results).toMatchObject([
        { id: "four", status: "merged", into: "c" },
        { id: "late", status: "merged", into: "b" },
      ])
      expect(records).toEqual([
        expect.objectContaining({ record: "a", mergedInto: "b" }),
        expect.objectContaining({ record: "c" }),
        expect.objectContaining({ record: "b", mergedInto: "c" }),
      ])
      expect(count).toBe(1)
      expect(await liveLinks()).toMatchObject([{ subscriptionId: "c" }])
    })

    it("may be added as another subscription, and the first one stays without", async () => {
      // The link of a calendar marked as deleted must not hold the address.
      await addThenLose("a", { isMarked: true })
      const { id, token } = await importLink()
      const { results, records } = await send([
        calendarChange("two", "b", token),
      ])
      expect(results).toEqual([{ id: "two", status: "ok", version: 2 }])
      expect(records).toMatchObject([
        { record: "a", calendar: null },
        { record: "b", calendar: { id } },
      ])
    })

    it("waits with its change when the answer is full", async () => {
      await addThenLose("a")
      const { id, token } = await importLink()
      const fill = (index: number, length: number) =>
        eventChange(`fill-${index}-${length}`, `event-${index}`, {
          description: "x".repeat(length),
        })
      const roomLeft = async () =>
        SYNC_LIMITS.messageBytes - sizeOf(await send([]))
      const isNearlyFull = Math.floor(SYNC_LIMITS.messageBytes / 10_400)
      await send(
        Array.from({ length: isNearlyFull }, (_, index) => fill(index, 10_000)),
      )
      // Room for a new name, and not for a calendar.
      for (let index = 100; (await roomLeft()) > 200; index++) {
        await send([fill(index, 0)], alice, 0)
        const length = Math.min(10_000, (await roomLeft()) - 180)
        if (length > 0)
          await send([{ ...fill(index, length), seen: 999 }], alice, 0)
      }

      const change = again("again", "a", token)
      const answer = await send([
        // The subscription is written, for this change only.
        again("rename", "a", "unknown", { set: { name: "Mon année" } }),
        change,
      ])
      expect(answer.results).toMatchObject([{ id: "rename", status: "ok" }])
      expect(answer.more).toBe(true)
      expect(await liveLinks()).toEqual([])

      const next = await send([change], alice, answer.position)
      expect(next.results).toMatchObject([{ id: "again", status: "ok" }])
      expect(await liveLinks()).toMatchObject([{ calendarId: id }])
    })
  })

  describe("a new link for a calendar that stopped", () => {
    const fail = async (
      calendar: Calendar,
      { since = 6, days = 3, updated = 7 } = {},
    ) => {
      await manager.update(
        Calendar,
        { id: calendar.id },
        { lastUpdatedAt: daysAgo(updated) },
      )
      await manager.save(CalendarRefresh, {
        calendarId: calendar.id,
        host: "ade.example.test",
        linkHash: calendar.id,
        workedAt: daysAgo(updated),
        failingSince: daysAgo(since),
        failedDays: days,
        lastFailedOn: "2026-12-24",
        lastFailure: "http_client",
      })
      return calendar
    }

    const importFailed = async (series?: Parameters<typeof fail>[1]) =>
      fail(await importLink(), series)

    const importNewLink = (changed: Partial<Calendar> = {}) =>
      importLink({ url: `${URL}3`, ...changed })

    /** What the apps send: the calendar shown again, and the new token. */
    const replace = (id: string, link: string, changed: object = {}) => ({
      ...calendarChange(id, "mine", link),
      seen: 99,
      set: { visible: true },
      ...changed,
    })

    it("takes its place, and the name and the colour stay", async () => {
      const old = await importFailed()
      await send([
        calendarChange("one", "mine", old.token, {
          name: "Ma L2",
          color: "#0F766E",
        }),
      ])
      const { id, token } = await importNewLink()

      const { results, count } = await send([replace("two", token)])
      expect(results).toEqual([{ id: "two", status: "ok", version: 2 }])
      expect(count).toBe(1)
      expect(await liveLinks()).toMatchObject([
        { subscriptionId: "mine", calendarId: id },
      ])

      // Another device, which knows the first version only.
      const { records } = await send([], alice, 1)
      expect(records).toEqual([
        expect.objectContaining({
          record: "mine",
          fields: { name: "Ma L2", visible: true, color: "#0F766E" },
          calendar: expect.objectContaining({ id }),
        }),
      ])
      // The old one stays for the other students who have it.
      expect(await manager.countBy(Calendar, { id: old.id })).toBe(1)
    })

    it.each([
      ["works", null],
      ["fails since four days", { since: 4 }],
      ["failed on two days", { days: 2 }],
      ["worked again", { updated: 0 }],
    ])("does nothing to a calendar that %s", async (_case, series) => {
      const old = await importLink()
      if (series) await fail(old, series)
      await send([calendarChange("one", "mine", old.token)])
      const { token } = await importNewLink()

      const { records } = await send([replace("two", token)])
      expect(records).toMatchObject([{ calendar: { id: old.id } }])
      expect(await liveLinks()).toMatchObject([{ calendarId: old.id }])
    })

    it("keeps the first of two devices that each took a new link", async () => {
      const old = await importFailed()
      await send([calendarChange("one", "mine", old.token)])
      const [first, second] = [
        await importNewLink(),
        await importNewLink({ url: `${URL}4` }),
      ]

      await send([replace("two", first.token)])
      const { records } = await send([replace("three", second.token)])
      expect(records).toMatchObject([{ calendar: { id: first.id } }])

      const both = [
        replace("four", second.token),
        replace("five", second.token),
      ]
      await send(both)
      expect(await liveLinks()).toMatchObject([{ calendarId: first.id }])
    })

    it("counts once when the change is sent twice", async () => {
      const old = await importFailed()
      await send([calendarChange("one", "mine", old.token)])
      const { token } = await importNewLink()
      const change = replace("two", token)

      const first = await send([change])
      expect(await send([change])).toEqual(first)
      expect(await liveLinks()).toHaveLength(1)
    })

    it("is only a new import when the address is the same", async () => {
      const old = await importFailed()
      await send([calendarChange("one", "mine", old.token)])
      const { id, token } = await importLink()

      const { results, count } = await send([replace("two", token)])
      expect(results).toMatchObject([{ id: "two", status: "ok" }])
      expect(count).toBe(1)
      expect(await liveLinks()).toMatchObject([
        { subscriptionId: "mine", calendarId: id },
      ])
    })

    it("ignores the token it has, one that is unknown, and one that stopped too", async () => {
      const old = await importFailed()
      const other = await fail(await importNewLink())
      await send([calendarChange("one", "mine", old.token)])

      const results = await resultsOf([
        replace("same", old.token),
        replace("unknown", "unknown"),
        replace("stopped", other.token),
      ])
      expect(results.map(({ status }) => status)).toEqual(["ok", "ok", "ok"])
      expect(await liveLinks()).toMatchObject([{ calendarId: old.id }])
    })

    it("joins the calendar that the account has already", async () => {
      const old = await importFailed()
      const { token } = await importNewLink()
      await send([
        calendarChange("one", "mine", old.token),
        calendarChange("two", "kept", token),
      ])

      const { results, count } = await send([replace("three", token)])
      expect(results).toMatchObject([
        { id: "three", status: "merged", into: "kept" },
      ])
      expect(count).toBe(1)
      expect(await liveLinks()).toMatchObject([{ subscriptionId: "kept" }])
    })

    it("joins one that stopped too, and brings it the calendar that works", async () => {
      const old = await importFailed()
      const other = await fail(await importNewLink())
      await send([
        calendarChange("one", "mine", old.token),
        calendarChange("two", "kept", other.token),
      ])
      const { id, token } = await importNewLink()

      const results = await resultsOf([replace("three", token)])
      expect(results).toMatchObject([{ status: "merged", into: "kept" }])
      expect(await liveLinks()).toMatchObject([
        { subscriptionId: "kept", calendarId: id },
      ])
      // The other devices hear of it.
      const { records } = await send([], alice, 2)
      expect(records).toContainEqual(
        expect.objectContaining({
          record: "kept",
          calendar: expect.objectContaining({ id }),
        }),
      )
    })

    it("changes nothing with a change that is refused", async () => {
      const old = await importFailed()
      await send([calendarChange("one", "mine", old.token)])
      const [first, second] = [
        await importNewLink(),
        await importNewLink({ url: `${URL}4` }),
      ]
      const name = "A longer name of the student"
      await manager.update(
        Account,
        { id: alice.id },
        { storedBytes: EDITED_ACCOUNT_BYTES },
      )

      const results = await resultsOf([
        replace("two", first.token, { set: { name } }),
        // Nothing of the first one stays: this one still finds a stopped calendar.
        replace("three", second.token),
      ])
      expect(results).toMatchObject([
        refused("two", "account_full"),
        { status: "ok" },
      ])
      expect(await liveLinks()).toMatchObject([{ calendarId: second.id }])
    })

    it("keeps the link that fits in the answer when the next one does not", async () => {
      const text = (id: string, length: number) =>
        eventChange(id, id, { description: "x".repeat(length) })
      const texts = Array.from({ length: 102 }, (_, index) =>
        text(`event-${100 + index}`, 10_000),
      )
      const old = await importFailed()
      const { token } = await importNewLink()
      const first = (length: number) => [
        calendarChange("one", "mine", old.token, { name: "L2" }),
        text("last", length),
      ]
      // The same answer for another account tells how much room is left.
      const bob = await createAccount(dataSource, "bob")
      await send(texts, bob)
      const rehearsal = await send(first(1000), bob)
      expect(rehearsal.more).toBe(false)
      const room =
        SYNC_LIMITS.messageBytes - Buffer.byteLength(JSON.stringify(rehearsal))

      await send(texts)
      const { more, results } = await send([
        // Leaves less than the longer name takes.
        ...first(1000 + room - 60),
        replace("two", token, { set: { name: "x".repeat(100) } }),
      ])
      expect(more).toBe(true)
      expect(results).toMatchObject([
        { id: "one", status: "ok" },
        { id: "last", status: "ok" },
      ])
      expect(await liveLinks()).toMatchObject([
        { subscriptionId: "mine", calendarId: old.id },
      ])
    })
  })

  it("adds a subscription again after a restore that lost it", async () => {
    const { id, token } = await importLink()
    await send([calendarChange("one", "a", token)])
    // The backup was made before: neither the item, nor its link, nor the change.
    await manager.delete(SyncRecord, { accountId: alice.id })
    await manager.delete(AccountCalendar, { accountId: alice.id })
    await manager.delete(SyncAccepted, { accountId: alice.id })
    await manager.update(
      Account,
      { id: alice.id },
      { version: 0, totalRecords: 0, liveRecords: 0, storedBytes: 0 },
    )

    const repair = { ...calendarChange(randomUUID(), "a", token), at: null }
    expect(await resultsOf([repair])).toEqual([
      { id: repair.id, status: "ok", version: 1 },
    ])
    expect(await liveLinks()).toMatchObject([
      { subscriptionId: "a", calendarId: id },
    ])
  })

  it("leaves the calendar to the others when a student or an account goes", async () => {
    const bob = await createAccount(dataSource, "bob")
    const calendar = await importLink({ name: "Shared" })
    const before = await manager.findOneBy(Calendar, { id: calendar.id })
    await send([calendarChange("one", "mine", calendar.token)])
    await send([calendarChange("one", "his", calendar.token)], bob)

    await send([deletion("two", "mine", 1)])
    await manager.delete(Account, { id: bob.id })

    expect(await manager.findOneBy(Calendar, { id: calendar.id })).toEqual(
      before,
    )
    expect(await manager.find(AccountCalendar)).toMatchObject([
      { accountId: alice.id, deletedAt: expect.any(Date) },
    ])
    expect(await manager.count(School)).toBe(0)
  })

  it("writes only the links of the changes that fit in the answer", async () => {
    const [first, second] = [
      await importLink(),
      await importLink({ url: `${URL}3` }),
    ]
    // Events that leave no room for the last change.
    const events = Array.from({ length: 95 }, (_, index) =>
      eventChange(`event-${index}`, `event-${index}`, {
        description: "x".repeat(10_000),
      }),
    )
    await send(events)
    const big = Array.from({ length: 30 }, (_, index) =>
      eventChange(`big-${index}`, `big-${index}`, {
        description: "x".repeat(10_000),
      }),
    )
    const answer = await send([
      calendarChange("one", "a", first.token),
      ...big,
      calendarChange("two", "b", second.token),
    ])
    expect(answer.more).toBe(true)
    expect(answer.results.map(({ id }) => id)).not.toContain("two")
    expect(await liveLinks()).toMatchObject([{ subscriptionId: "a" }])
  })
})
