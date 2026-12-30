import { randomUUID } from "node:crypto"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import { preSerializedJsonOf } from "modules/sync/engine/sync-page"
import { SyncService } from "modules/sync/engine/sync.service"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import { untilLocked } from "test-utils/sync/until-locked"
import {
  createAccount,
  eventChange,
  personOf,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { DataSource, type EntityManager, type QueryRunner } from "typeorm"

const ALICE = personOf("alice")

describe("a sync beside something else on the same account", () => {
  let service: SyncService
  let dataSource: DataSource
  let manager: EntityManager
  let account: TestAccount
  /** The other connection. */
  let other: QueryRunner

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    service = module.get(SyncService)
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

  const lockAccount = async () => {
    await other.startTransaction()
    await other.query(`SELECT 1 FROM "account" WHERE "id" = $1 FOR UPDATE`, [
      account.id,
    ])
  }

  const untilWaiting = (count: number) => untilLocked(dataSource, count)

  const counts = async () => ({
    records: await manager.countBy(SyncRecord, { accountId: account.id }),
    accepted: await manager.countBy(SyncAccepted, { accountId: account.id }),
  })

  it("gives two devices at the same moment two versions, and the second one sees the first", async () => {
    await lockAccount()
    const both = ["one", "two"].map((name) =>
      service.sync(ALICE, requestOf(account, [eventChange(name, name)])),
    )
    await untilWaiting(2)
    await other.commitTransaction()

    const answers = await Promise.all(both)
    const [first, second] = answers.sort((a, b) => a.position - b.position)
    expect(first).toMatchObject({ position: 1, count: 1 })
    expect(first.records.map(({ version }) => version)).toEqual([1])
    expect(second).toMatchObject({ position: 2, count: 2 })
    expect(second.records.map(({ version }) => version)).toEqual([1, 2])
  })

  it("never hides a version below the position it answers", async () => {
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        service.sync(
          ALICE,
          requestOf(account, [
            eventChange(`change-${index}`, `event-${index}`),
          ]),
        ),
      ),
    )

    for (const { position, records } of answers)
      expect(records.map(({ version }) => version)).toEqual(
        Array.from({ length: position }, (_, index) => index + 1),
      )
    expect(
      answers.map(({ position }) => position).sort((a, b) => a - b),
    ).toEqual(Array.from({ length: 12 }, (_, index) => index + 1))
  })

  it("applies once a request that the device sent twice at the same moment", async () => {
    const request = requestOf(account, [eventChange("one", "event")])
    await lockAccount()
    const both = [service.sync(ALICE, request), service.sync(ALICE, request)]
    await untilWaiting(2)
    await other.commitTransaction()

    const [first, second] = await Promise.all(both)
    expect(second).toEqual(first)
    expect(first.results).toEqual([{ id: "one", status: "ok", version: 1 }])
    expect(await counts()).toEqual({ records: 1, accepted: 1 })
  })

  it("finds the account gone, after waiting for what erased it", async () => {
    await lockAccount()
    const sync = service.sync(
      ALICE,
      requestOf(account, [eventChange("one", "event")]),
    )
    const refused = expect(sync).rejects.toMatchObject({
      code: "ACCOUNT_NOT_STARTED",
    })
    await untilWaiting(1)
    await other.manager.delete(Account, { id: account.id })
    await other.commitTransaction()
    await refused
  })

  it("finds the account deleted, after waiting for the deletion", async () => {
    await lockAccount()
    const sync = service.sync(
      ALICE,
      requestOf(account, [eventChange("one", "event")]),
    )
    const refused = expect(sync).rejects.toMatchObject({
      code: "ACCOUNT_DELETED",
    })
    await untilWaiting(1)
    const { issuer, subject } = ALICE
    await other.manager.insert(ClosedAccount, {
      id: account.id,
      issuer,
      subject,
    })
    await other.manager.delete(Account, { id: account.id })
    await other.commitTransaction()

    await refused
    expect(await counts()).toEqual({ records: 0, accepted: 0 })
  })

  it("is over before a deletion that came during it, which leaves nothing", async () => {
    const repository = serviceRepository()
    const saveItems = repository.saveItems.bind(repository)
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const saving = new Promise<void>((resolve) => {
      jest
        .spyOn(repository, "saveItems")
        .mockImplementation(async (...given: Parameters<typeof saveItems>) => {
          resolve()
          await gate
          await saveItems(...given)
        })
    })
    const sync = service.sync(
      ALICE,
      requestOf(account, [eventChange("one", "event")]),
    )
    await saving
    const deletion = other.manager.delete(Account, { id: account.id })
    await untilWaiting(1)
    release()

    expect(await sync).toMatchObject({ position: 1, count: 1 })
    await deletion
    expect(await counts()).toEqual({ records: 0, accepted: 0 })
  })

  const serviceRepository = () =>
    (service as unknown as { store: SyncRepository }).store

  describe("when the database was restored between two requests", () => {
    /** The database of an earlier moment: the second event is lost. */
    const restore = async () => {
      const id = account.id
      await manager.delete(SyncRecord, { accountId: id, version: 2 })
      await manager.delete(SyncAccepted, { accountId: id, changeId: "two" })
      await manager.update(
        Account,
        { id },
        { version: 1, liveRecords: 1, totalRecords: 1 },
      )
    }

    beforeEach(async () => {
      await service.sync(
        ALICE,
        requestOf(account, [
          eventChange("one", "event-1"),
          eventChange("two", "event-2"),
        ]),
      )
      await restore()
    })

    it("starts a new epoch, applies nothing, then takes everything again", async () => {
      const lost = eventChange("two", "event-2")
      const answer = await service.sync(ALICE, requestOf(account, [lost], 2))

      const restores = [{ epoch: account.epoch, position: 1 }]
      expect(answer).toEqual({
        epoch: expect.not.stringMatching(account.epoch),
        restart: true,
        restores,
        results: [],
        records: [],
        position: 0,
        more: false,
        count: null,
      })
      expect(await counts()).toEqual({ records: 1, accepted: 1 })

      const again = await service.sync(
        ALICE,
        requestOf({ ...account, epoch: answer.epoch }, [lost]),
      )
      expect(again).toMatchObject({
        restart: false,
        restores,
        results: [{ id: "two", status: "ok", version: 2 }],
        position: 2,
        count: 2,
      })
    })

    it("answers so with nothing to send, and starts one epoch for two devices", async () => {
      await lockAccount()
      const both = [
        service.sync(ALICE, requestOf(account, [], 2)),
        service.sync(ALICE, requestOf(account, [], 2)),
      ]
      await untilWaiting(2)
      await other.commitTransaction()

      const [first, second] = await Promise.all(both)
      expect(first.restart).toBe(true)
      expect(second).toEqual(first)
      expect(second.restores).toHaveLength(1)
    })

    it("restarts a device that knew another epoch, even with an older position", async () => {
      const elsewhere = { ...account, epoch: randomUUID() }
      const answer = await service.sync(ALICE, requestOf(elsewhere, [], 1))
      expect(answer).toMatchObject({
        restart: true,
        epoch: account.epoch,
        restores: [],
      })
    })
  })

  describe("the date of last use", () => {
    const lastUse = async () =>
      (await manager.findOneByOrFail(Account, { id: account.id })).lastUsedAt

    const setLastUse = (lastUsedAt: Date) =>
      manager.update(Account, { id: account.id }, { lastUsedAt })

    const NOW = new Date("2026-10-04T12:00:00Z")
    const HOUR = 60 * 60 * 1000

    // Else a clock that was ahead at the warning ends the account two years later.
    it("takes back the warning of an unused account", async () => {
      await setLastUse(new Date(NOW.getTime() - 25 * HOUR))
      await manager.update(
        Account,
        { id: account.id },
        { unusedWarningSentAt: new Date(NOW.getTime() + 2 * HOUR) },
      )
      await service.sync(ALICE, requestOf(account, []), NOW)
      expect(
        await manager.findOneByOrFail(Account, { id: account.id }),
      ).toMatchObject({ lastUsedAt: NOW, unusedWarningSentAt: null })
    })

    it.each([
      ["a sync with nothing to send and nothing new", []],
      ["a sync that writes", [eventChange("one", "event")]],
    ])("moves after %s, at most once a day", async (_name, changes) => {
      await setLastUse(new Date(NOW.getTime() - 25 * HOUR))
      await service.sync(ALICE, requestOf(account, changes), NOW)
      expect(await lastUse()).toEqual(NOW)

      const later = new Date(NOW.getTime() + 23 * HOUR)
      await service.sync(ALICE, requestOf(account, changes), later)
      expect(await lastUse()).toEqual(NOW)
    })

    it("asks for no lock the rest of the day when nothing is new", async () => {
      await setLastUse(NOW)
      await lockAccount()

      const answer = await service.sync(ALICE, requestOf(account), NOW)
      expect(answer).toMatchObject({ position: 0, count: 0 })
      expect(await lastUse()).toEqual(NOW)
    })

    it("downloads without blocking on the account write lock", async () => {
      await service.sync(
        ALICE,
        requestOf(account, [
          eventChange("one", "event-1"),
          eventChange("two", "event-2"),
        ]),
        NOW,
      )
      await setLastUse(NOW)
      await lockAccount()

      const answer = await service.sync(ALICE, requestOf(account, [], 0), NOW)
      expect(answer).toMatchObject({ position: 2, count: 2, more: false })
      expect(answer.records.map(({ version }) => version)).toEqual([1, 2])
      expect(preSerializedJsonOf(answer)).toBe(JSON.stringify(answer))
    })

    it("keeps a consistent snapshot during a read-only download while a write commits", async () => {
      await service.sync(
        ALICE,
        requestOf(account, [
          eventChange("one", "event-1"),
          eventChange("two", "event-2"),
        ]),
        NOW,
      )
      await setLastUse(NOW)

      const repository = serviceRepository()
      const itemsAbove = repository.itemsAbove.bind(repository)
      let releaseReader = () => {}
      const gate = new Promise<void>((resolve) => (releaseReader = resolve))
      const readerInSnapshot = new Promise<void>((resolve) => {
        jest
          .spyOn(repository, "itemsAbove")
          .mockImplementationOnce(async function* (
            ...args: Parameters<typeof itemsAbove>
          ) {
            resolve()
            await gate
            yield* itemsAbove(...args)
          })
      })

      const download = service.sync(ALICE, requestOf(account, [], 0), NOW)
      await readerInSnapshot

      // Commit a concurrent write (updating event-1 and adding event-3) AFTER
      // the reader's REPEATABLE READ snapshot has already read `account`.
      const written = await service.sync(
        ALICE,
        requestOf(
          account,
          [
            {
              ...eventChange("edit-one", "event-1", { title: "Updated" }),
              seen: 2,
            },
            eventChange("three", "event-3"),
          ],
          2,
        ),
        NOW,
      )
      expect(written).toMatchObject({ position: 4, count: 3 })

      releaseReader()
      const answer = await download
      // Reader sees the exact pre-write snapshot: version 2, count 2, old title.
      expect(answer).toMatchObject({ position: 2, count: 2, more: false })
      expect(answer.records.map(({ version }) => version)).toEqual([1, 2])
      expect(preSerializedJsonOf(answer)).toBe(JSON.stringify(answer))
    })

    it("serializes a returning deletion-eligible download behind an in-flight deletion", async () => {
      await service.sync(
        ALICE,
        requestOf(account, [eventChange("one", "event-1")]),
        NOW,
      )
      const oldUse = new Date(NOW.getTime() - 25 * 30 * 24 * HOUR)
      const oldWarning = new Date(NOW.getTime() - 35 * 24 * HOUR)
      await manager.update(
        Account,
        { id: account.id },
        { lastUsedAt: oldUse, unusedWarningSentAt: oldWarning },
      )
      const hintedAccount = await manager.findOneByOrFail(Account, {
        id: account.id,
      })

      await lockAccount()
      const download = service.sync(
        hintedAccount,
        requestOf(account, [], 0),
        NOW,
      )
      const refused = expect(download).rejects.toMatchObject({
        code: "ACCOUNT_DELETED",
      })
      await untilWaiting(1)

      const { issuer, subject } = ALICE
      await other.manager.insert(ClosedAccount, {
        id: account.id,
        issuer,
        subject,
      })
      await other.manager.delete(Account, { id: account.id })
      await other.commitTransaction()

      await refused
    })

    it("preserves a returning deletion-eligible account when its download acquires the lock first", async () => {
      await service.sync(
        ALICE,
        requestOf(account, [eventChange("one", "event-1")]),
        NOW,
      )
      const oldUse = new Date(NOW.getTime() - 25 * 30 * 24 * HOUR)
      const oldWarning = new Date(NOW.getTime() - 35 * 24 * HOUR)
      await manager.update(
        Account,
        { id: account.id },
        { lastUsedAt: oldUse, unusedWarningSentAt: oldWarning },
      )
      const hintedAccount = await manager.findOneByOrFail(Account, {
        id: account.id,
      })

      const repository = serviceRepository()
      const itemsAbove = repository.itemsAbove.bind(repository)
      let releaseDownload = () => {}
      const gate = new Promise<void>((resolve) => (releaseDownload = resolve))
      const downloadLocked = new Promise<void>((resolve) => {
        jest
          .spyOn(repository, "itemsAbove")
          .mockImplementationOnce(async function* (
            ...args: Parameters<typeof itemsAbove>
          ) {
            resolve()
            await gate
            yield* itemsAbove(...args)
          })
      })

      const download = service.sync(
        hintedAccount,
        requestOf(account, [], 0),
        NOW,
      )
      await downloadLocked

      // Simulate UnusedAccountsService's locked deletion check waiting behind the download.
      const deletionAttempt = (async () => {
        await other.startTransaction()
        const locked = await other.manager.findOne(Account, {
          where: { id: account.id },
          lock: { mode: "pessimistic_write" },
        })
        const mayClose =
          locked !== null &&
          locked.lastUsedAt <= new Date(NOW.getTime() - 24 * 30 * 24 * HOUR) &&
          locked.unusedWarningSentAt !== null &&
          locked.unusedWarningSentAt > locked.lastUsedAt
        if (mayClose) {
          await other.manager.delete(Account, { id: account.id })
        }
        await other.commitTransaction()
        return mayClose
      })()

      await untilWaiting(1)
      releaseDownload()

      const [answer, deleted] = await Promise.all([download, deletionAttempt])
      expect(answer).toMatchObject({ position: 1, count: 1, more: false })
      expect(deleted).toBe(false)
      expect(
        await manager.findOneByOrFail(Account, { id: account.id }),
      ).toMatchObject({ lastUsedAt: NOW, unusedWarningSentAt: null })
    })

    it.each([
      ["of another person", personOf("bob"), "OTHER_ACCOUNT"],
      ["refused for its form", ALICE, "INVALID_REQUEST"],
    ])("stays after a request %s", async (_name, person, code) => {
      const before = new Date(NOW.getTime() - 25 * HOUR)
      await setLastUse(before)
      const request = {
        ...requestOf(account),
        position: code === "INVALID_REQUEST" ? -1 : 0,
      }
      await expect(service.sync(person, request, NOW)).rejects.toMatchObject({
        code,
      })
      expect(await lastUse()).toEqual(before)
    })
  })
})
