import { subDays } from "date-fns"
import { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataRetentionModule } from "modules/data-retention/data-retention.module"
import { DataRetentionRepository } from "modules/data-retention/repositories/data-retention.repository"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { SyncService } from "modules/sync/engine/sync.service"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import {
  calendarChange,
  createAccount,
  personOf,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { untilLocked } from "test-utils/sync/until-locked"
import { DataSource, type EntityManager, type QueryRunner } from "typeorm"

const NOW = new Date("2026-12-11T03:00:00.000Z")
const CUTOFF = subDays(NOW, 365)

describe("a link beside something else at the same moment", () => {
  let service: SyncService
  let retention: DataRetentionRepository
  let dataSource: DataSource
  let manager: EntityManager
  let account: TestAccount
  /** The other connection. */
  let other: QueryRunner

  beforeAll(async () => {
    const module = await createTestModule({
      imports: [SyncModule, DataRetentionModule],
    })
    service = module.get(SyncService)
    retention = module.get(DataRetentionRepository)
    dataSource = module.get(DataSource)
    manager = dataSource.manager
  })

  beforeEach(async () => {
    account = await createAccount(dataSource)
    other = dataSource.createQueryRunner()
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    if (other.isTransactionActive) await other.rollbackTransaction()
    await other.release()
  })

  /** A calendar that nobody opened for more than a year. */
  const createUnused = () =>
    calendarFactory().create({
      url: "https://ade.example.test/ics",
      lastAccessedAt: subDays(NOW, 400),
    })

  const add = (id: string, token: string) =>
    service.sync(
      personOf("alice"),
      requestOf(account, [calendarChange(id, id, token)]),
    )

  /** A subscription whose calendar support deleted. */
  const addThenLose = async (id: string) => {
    const { id: calendarId, token } = await createUnused()
    await add(id, token)
    await manager.delete(Calendar, { id: calendarId })
  }

  /** The same item, with the token of a new calendar. */
  const addAgain = (id: string, record: string, token: string) =>
    service.sync(
      personOf("alice"),
      requestOf(account, [
        {
          ...calendarChange(id, record, token),
          seen: 99,
          set: { visible: true },
        },
      ]),
    )

  const runJob = () => retention.deleteInactiveCalendarsBatch(CUTOFF, 10)

  const exists = ({ id }: Calendar) => manager.existsBy(Calendar, { id })

  /** Stops the next transaction when its work is done, before its commit. */
  const holdNextTransaction = () => {
    const transaction = dataSource.transaction.bind(dataSource) as (
      isolation: "READ COMMITTED",
      run: (manager: EntityManager) => Promise<unknown>,
    ) => Promise<unknown>
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const worked = new Promise<void>((resolve) => {
      const held: typeof transaction = (isolation, run) =>
        transaction(isolation, async (own) => {
          const result = await run(own)
          resolve()
          await gate
          return result
        })
      jest.spyOn(dataSource, "transaction").mockImplementationOnce(held)
    })
    return { worked, release }
  }

  it("is one subscription when two devices add the same address", async () => {
    const [first, second] = [await createUnused(), await createUnused()]
    await other.startTransaction()
    await other.query(`SELECT 1 FROM "account" WHERE "id" = $1 FOR UPDATE`, [
      account.id,
    ])
    const both = [add("phone", first.token), add("tablet", second.token)]
    await untilLocked(dataSource, 2)
    await other.commitTransaction()

    const results = (await Promise.all(both)).map(({ results }) => results[0])
    const added = results.find(({ status }) => status === "ok")!
    const merged = results.find(({ status }) => status === "merged")!
    expect(merged.into).toBe(added.id)
    expect(await manager.find(AccountCalendar)).toMatchObject([
      { subscriptionId: added.id, deletedAt: null },
    ])
  })

  it("keeps the calendar from the job, when the link comes first", async () => {
    const calendar = await createUnused()
    const { worked, release } = holdNextTransaction()
    const sync = add("mine", calendar.token)
    await worked

    // The link is not committed yet: the job cannot see it.
    expect(await runJob()).toBe(0)
    release()
    expect((await sync).results).toMatchObject([{ status: "ok" }])
    expect(await runJob()).toBe(0)
    expect(await exists(calendar)).toBe(true)
  })

  it("is refused when the job comes first", async () => {
    const calendar = await createUnused()
    const { worked, release } = holdNextTransaction()
    const job = runJob()
    await worked

    const sync = add("mine", calendar.token)
    await untilLocked(dataSource, 1)
    release()

    expect(await job).toBe(1)
    expect((await sync).results).toEqual([
      {
        id: "mine",
        status: "refused",
        refused: [{ field: null, reason: "calendar_not_found" }],
      },
    ])
    expect(await manager.count(SyncRecord)).toBe(0)
    expect(await manager.count(AccountCalendar)).toBe(0)
  })

  it("is seen by the job when it was committed after the job read the links", async () => {
    const [linked, unused] = [await createUnused(), await createUnused()]
    await add("mine", linked.token)
    // What the first query of the job answers when it began before that commit.
    const transaction = dataSource.transaction.bind(dataSource)
    jest.spyOn(dataSource, "transaction").mockImplementationOnce(((
      _isolation: string,
      run: (manager: EntityManager) => Promise<unknown>,
    ) =>
      transaction((own) => {
        jest
          .spyOn(own, "query")
          .mockResolvedValueOnce([{ id: linked.id }, { id: unused.id }])
        return run(own)
      })) as typeof dataSource.transaction)

    expect(await runJob()).toBe(1)
    expect(await exists(linked)).toBe(true)
    expect(await exists(unused)).toBe(false)
  })

  it("does not make the job wait for an account that is being deleted", async () => {
    const calendars = [await createUnused(), await createUnused()]
    for (const [index, { id }] of calendars.entries())
      await manager.insert(AccountCalendar, {
        accountId: account.id,
        subscriptionId: `removed-${index}`,
        calendarId: id,
        addressKey: `key-${index}`,
        deletedAt: NOW,
      })
    // The deletion is halfway: it took one of the two ended links. If the job
    // took the other one and waited for this one, each would wait for the other.
    await other.startTransaction()
    await other.query(`SELECT 1 FROM "account" WHERE "id" = $1 FOR UPDATE`, [
      account.id,
    ])
    await other.manager.delete(AccountCalendar, { calendarId: calendars[1].id })

    const job = runJob()
    await Promise.race([job, untilLocked(dataSource, 1)])
    await other.manager.delete(Account, { id: account.id })
    await other.commitTransaction()

    expect(await job).toBe(1)
    expect(await exists(calendars[1])).toBe(true)
    expect(await runJob()).toBe(1)
    expect(await manager.count(Calendar)).toBe(0)
  })

  it("is refused when support deletes the calendar first", async () => {
    const calendar = await createUnused()
    await other.startTransaction()
    await other.manager.delete(Calendar, { id: calendar.id })
    const sync = add("mine", calendar.token)
    await untilLocked(dataSource, 1)
    await other.commitTransaction()

    expect((await sync).results).toMatchObject([
      { refused: [{ reason: "calendar_not_found" }] },
    ])
  })

  describe("when the calendar is added again", () => {
    it("is made by the first of two devices, and stays", async () => {
      await addThenLose("mine")
      const [first, second] = [await createUnused(), await createUnused()]
      await other.startTransaction()
      await other.query(`SELECT 1 FROM "account" WHERE "id" = $1 FOR UPDATE`, [
        account.id,
      ])
      const both = [
        addAgain("phone", "mine", first.token),
        addAgain("tablet", "mine", second.token),
      ]
      await untilLocked(dataSource, 2)
      await other.commitTransaction()

      const answers = await Promise.all(both)
      expect(answers.map(({ results }) => results[0].status)).toEqual([
        "ok",
        "ok",
      ])
      const isFirst = answers[0].results[0].version === 2
      const links = await manager.find(AccountCalendar)
      expect(links).toMatchObject([
        {
          subscriptionId: "mine",
          calendarId: (isFirst ? first : second).id,
          deletedAt: null,
        },
      ])
    })

    it("keeps the new calendar from the job", async () => {
      await addThenLose("mine")
      const calendar = await createUnused()
      const { worked, release } = holdNextTransaction()
      const sync = addAgain("again", "mine", calendar.token)
      await worked
      expect(await runJob()).toBe(0)
      release()
      await sync
      expect(await runJob()).toBe(0)
      expect(await exists(calendar)).toBe(true)
    })

    it.each(["the job", "support"])(
      "is ignored when %s deletes the new calendar first",
      async (who) => {
        await addThenLose("mine")
        const calendar = await createUnused()
        const held = who === "the job" ? holdNextTransaction() : null
        const job = held && runJob()
        await held?.worked
        if (!held) {
          await other.startTransaction()
          await other.manager.delete(Calendar, { id: calendar.id })
        }
        const sync = addAgain("again", "mine", calendar.token)
        await untilLocked(dataSource, 1)
        if (held) held.release()
        else await other.commitTransaction()
        await job

        // A good edit is never refused for its token.
        const { results, records } = await sync
        expect(results).toEqual([{ id: "again", status: "ok", version: 2 }])
        expect(records).toMatchObject([{ record: "mine", calendar: null }])
        expect(await manager.count(AccountCalendar)).toBe(0)
      },
    )
  })
})
