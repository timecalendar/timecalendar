import { subDays } from "date-fns"
import { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"
import { storedSizeOf } from "modules/sync/engine/sync-item"
import { SyncService } from "modules/sync/engine/sync.service"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import { personOf, writeState } from "test-utils/sync/sync-state"
import { DataSource, type EntityManager } from "typeorm"

const NOW = new Date("2026-10-04T03:00:00Z")
const ALICE = "0d52a1f3-0000-4000-8000-000000000001"
const BOB = "0d52a1f3-0000-4000-8000-000000000002"
const EPOCH = "6f1c0000-0000-4000-8000-000000000003"

describe("the daily cleanup", () => {
  let cleanup: SyncCleanupService
  let service: SyncService
  let manager: EntityManager
  let dataSource: DataSource

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    cleanup = module.get(SyncCleanupService)
    service = module.get(SyncService)
    dataSource = module.get(DataSource)
    manager = dataSource.manager
  })

  const createAccount = (id: string, subject: string) =>
    writeState(
      dataSource,
      {
        now: NOW.toISOString(),
        account: { id, epoch: EPOCH, version: 0, restores: [] },
        calendars: [],
        records: [],
        accepted: [],
      },
      subject,
    )

  /** Items deleted this many days ago, null for a live one. */
  const createItems = async (accountId: string, days: (number | null)[]) => {
    const items = days.map((ago, index) => ({
      accountId,
      kind: index % 2 ? "subject" : "calendar",
      recordId: `item-${index}`,
      version: index + 1,
      fields: { title: `Dentiste ${index}` },
      fieldVersions: { title: { version: 1, typed: 0 } },
      deletedAt: ago === null ? null : subDays(NOW, ago),
      mergedInto: ago === null || index % 2 ? null : "item-other",
      discarded: ago === null ? null : { title: `Dentiste ${index}` },
    }))
    await manager.save(SyncRecord, manager.create(SyncRecord, items))
    await manager.update(
      Account,
      { id: accountId },
      {
        version: items.length,
        totalRecords: items.length,
        liveRecords: items.filter((item) => !item.deletedAt).length,
        storedBytes: items.reduce((size, item) => size + storedSizeOf(item), 0),
      },
    )
  }

  const itemsOf = (accountId: string) =>
    manager.find(SyncRecord, {
      where: { accountId },
      order: { version: "ASC" },
    })

  it("erases the texts of the items deleted 30 days ago, and keeps their markers", async () => {
    await createAccount(ALICE, "alice")
    await createAccount(BOB, "bob")
    await createItems(ALICE, [null, 29, 30, 400])
    await createItems(BOB, [31, 32, 33, 34, 35])
    const before = await itemsOf(ALICE)

    // Smaller batches than what there is to do.
    expect(await cleanup.run(NOW, 2)).toEqual({ blanked: 7, forgotten: 0 })

    const after = await itemsOf(ALICE)
    const erased = { fields: {}, fieldVersions: {}, discarded: null }
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2))
    expect(after.slice(2)).toEqual(
      before
        .slice(2)
        .map((item) => Object.assign({}, item, erased, { blankedAt: NOW })),
    )
    for (const accountId of [ALICE, BOB]) {
      const items = await itemsOf(accountId)
      const account = await manager.findOneByOrFail(Account, { id: accountId })
      expect(account).toMatchObject({
        version: items.length,
        totalRecords: items.length,
        storedBytes: items.reduce((size, item) => size + storedSizeOf(item), 0),
      })
    }
    expect(await cleanup.run(NOW, 2)).toEqual({ blanked: 0, forgotten: 0 })
  })

  it("gives up the calendars removed 30 days ago, and no other link", async () => {
    await createAccount(ALICE, "alice")
    await createAccount(BOB, "bob")
    const days = [null, null, 29, null, 30]
    await createItems(ALICE, days)
    const calendars = await calendarFactory().createList(3)
    const link = (accountId: string, index: number, ago: number | null) => ({
      accountId,
      subscriptionId: `item-${index}`,
      calendarId: calendars[index / 2].id,
      addressKey: `address-${index}`,
      deletedAt: ago === null ? null : subDays(NOW, ago),
    })
    await manager.save(AccountCalendar, [
      ...[0, 2, 4].map((index) => link(ALICE, index, days[index])),
      // The same id in another account.
      link(BOB, 4, null),
    ])

    await cleanup.run(NOW)

    const left = await manager.find(AccountCalendar, {
      order: { subscriptionId: "ASC" },
    })
    expect(
      left.map(({ accountId, subscriptionId }) => [accountId, subscriptionId]),
    ).toEqual([
      [ALICE, "item-0"],
      [ALICE, "item-2"],
      [BOB, "item-4"],
    ])
    expect(await manager.count(Calendar)).toBe(3)
  })

  it("leaves a deleted item deleted for a device that returns", async () => {
    await createAccount(ALICE, "alice")
    await createItems(ALICE, [null, 40])
    await cleanup.run(NOW)

    const answer = await service.sync(personOf("alice"), {
      account: ALICE,
      epoch: EPOCH,
      position: 0,
      sentAt: NOW.toISOString(),
      format: 1,
      changes: [
        {
          id: "late",
          kind: "subject",
          record: "item-1",
          at: NOW.toISOString(),
          seen: 0,
          set: { rawTitle: "Algèbre" },
        },
      ],
    })

    expect(answer.results).toEqual([{ id: "late", status: "gone", version: 2 }])
    expect(answer.records[1]).toEqual({
      kind: "subject",
      record: "item-1",
      version: 2,
      deleted: true,
    })
  })

  it("forgets the changes accepted 180 days ago", async () => {
    await createAccount(ALICE, "alice")
    const days = [0, 179, 180, 181, 200, 300]
    await manager.save(
      SyncAccepted,
      manager.create(
        SyncAccepted,
        days.map((ago) => ({
          accountId: ALICE,
          changeId: `change-${ago}`,
          result: { status: "ok", version: 1 },
          acceptedAt: subDays(NOW, ago),
        })),
      ),
    )

    expect(await cleanup.run(NOW, 2)).toEqual({ blanked: 0, forgotten: 4 })
    const left = await manager.findBy(SyncAccepted, { accountId: ALICE })
    expect(left.map(({ changeId }) => changeId).sort()).toEqual([
      "change-0",
      "change-179",
    ])
  })
})
