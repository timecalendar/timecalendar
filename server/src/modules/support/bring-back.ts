import { RETENTION_DELETED_ITEM_TEXTS_DAYS } from "config/constants"
import { Account } from "modules/account/models/account.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { SyncWork } from "modules/sync/engine/sync-work"
import { calendarKind } from "modules/sync/kinds/calendar.model"
import { personalEventKind } from "modules/sync/kinds/personal-event.model"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { eventOfTask } from "modules/sync/kinds/task-owner"
import { taskKind } from "modules/sync/kinds/task.model"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import {
  type DeletedItem,
  findTasksOf,
  kindNameOf,
  loadDeletedItems,
  referenceOf,
} from "modules/support/deleted-items"
import {
  countHiddenDates,
  findRestOfSeries,
  hideReplacedDates,
} from "modules/support/bring-series-back"
import { describePlace } from "modules/support/series"
import {
  findAccount,
  isConfirmed,
  noAccount,
  type SupportCommand,
} from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"
import { type DataSource, type EntityManager, IsNull } from "typeorm"

interface Choice {
  /** An event before its tasks. */
  items: DeletedItem[]
  /** Deleted tasks of a chosen event that nothing links to its deletion. */
  leftOut: number
  /** Other deleted events of a chosen series, the first day first. */
  restOfSeries: DeletedItem[]
}

const refuse = (reason: string) =>
  new SupportError(`${reason}. Nothing was changed.`)

/** What comes back for these references. */
const choose = (
  accountId: string,
  deleted: readonly DeletedItem[],
  references: readonly string[],
): Choice => {
  const byReference = new Map(
    deleted.map((item) => [referenceOf(accountId, item), item]),
  )
  const chosen = new Set<DeletedItem>()
  const tasksOfEvents: DeletedItem[] = []
  for (const reference of references) {
    const item = byReference.get(reference.toLowerCase())
    if (!item)
      throw refuse(
        `One of these references names no item that can come back: it is unknown, not deleted, or deleted more than ${RETENTION_DELETED_ITEM_TEXTS_DAYS} days ago. See deleted-items`,
      )
    const { all, along } = findTasksOf(item, deleted)
    for (const one of [item, ...along]) chosen.add(one)
    tasksOfEvents.push(...all)
  }
  return {
    items: [...chosen].sort((a, b) => a.version - b.version),
    leftOut: new Set(tasksOfEvents.filter((task) => !chosen.has(task))).size,
    restOfSeries: findRestOfSeries(chosen, deleted),
  }
}

/** The tasks of an event that stays deleted would be seen nowhere. */
const checkOwners = async (work: SyncWork, items: readonly DeletedItem[]) => {
  const { kind } = personalEventKind
  const owners = items
    .filter((item) => item.kind === taskKind.kind)
    .flatMap(({ fields }) => eventOfTask(fields) ?? [])
  await work.load(owners.map((recordId) => ({ kind, recordId })))
  const comesBack = (recordId: string) =>
    items.some((item) => item.kind === kind && item.recordId === recordId)
  for (const recordId of owners)
    if (work.find(kind, recordId)?.deletedAt !== null && !comesBack(recordId))
      throw refuse(
        "The event of one of these tasks is deleted: bring the event back with it. When deleted-items does not list this event, the task cannot come back",
      )
}

const checkRoom = async (
  manager: EntityManager,
  account: Account,
  items: readonly DeletedItem[],
) => {
  if (account.liveRecords + items.length > SYNC_LIMITS.liveRecords)
    throw refuse("The account is full: the person has to delete something")
  const added = items.filter(({ kind }) => kind === calendarKind.kind).length
  if (added === 0) return
  const [{ count }]: { count: number }[] = await manager.query(
    `SELECT count(*)::int AS "count" FROM "sync_record"
     WHERE "accountId" = $1 AND "kind" = $2 AND "deletedAt" IS NULL`,
    [account.id, calendarKind.kind],
  )
  if (count + added > SYNC_LIMITS.calendars)
    throw refuse(
      `The account would have more than ${SYNC_LIMITS.calendars} calendars: the person has to remove one`,
    )
}

/**
 * The link of a removed calendar. False when the server no longer has the
 * calendar: the link goes, and the item is shown with `calendar: null`.
 */
const bringLinkBack = async (
  manager: EntityManager,
  accountId: string,
  subscriptionId: string,
): Promise<boolean> => {
  const link = await manager.findOneBy(AccountCalendar, {
    accountId,
    subscriptionId,
  })
  if (!link) return false
  // The account is locked before any calendar, as in a sync.
  const [calendar]: unknown[] = await manager.query(
    `SELECT 1 FROM "calendar" WHERE "id" = $1 AND "deletedAt" IS NULL
     FOR KEY SHARE`,
    [link.calendarId],
  )
  if (!calendar) {
    // An ended row would refuse the calendar when the student adds it again.
    await manager.delete(AccountCalendar, { accountId, subscriptionId })
    return false
  }
  const { addressKey } = link
  if (
    await manager.existsBy(AccountCalendar, {
      accountId,
      addressKey,
      deletedAt: IsNull(),
    })
  )
    throw refuse(
      "The person has already added this calendar again: it is in the account",
    )
  await manager.update(
    AccountCalendar,
    { accountId, subscriptionId },
    { deletedAt: null },
  )
  return true
}

/**
 * Gives these items a new version, as an edit does, so that every device
 * receives them with its next sync. The versions of their fields stay: an older
 * edit that waits on a device is judged as before.
 */
const bringItemsBack = (
  dataSource: DataSource,
  accountId: string,
  references: readonly string[],
) => {
  const store = new SyncRepository(dataSource)
  return store.inTransaction(async (manager) => {
    const account = await store.lockAccount(manager, accountId)
    if (!account) throw noAccount()
    const now = new Date()
    const deleted = await loadDeletedItems(store, manager, accountId, now)
    const { items } = choose(accountId, deleted, references)
    const work = new SyncWork(manager, store, account, now)
    work.remember(items)
    await checkOwners(work, items)
    await checkRoom(manager, account, items)

    let withoutCalendar = 0
    for (const item of items) {
      work.put({ ...item, deletedAt: null, discarded: null })
      if (item.kind !== calendarKind.kind) continue
      if (!(await bringLinkBack(manager, accountId, item.recordId)))
        withoutCalendar += 1
    }
    await hideReplacedDates(work, items)
    work.keep()
    await store.saveItems(manager, accountId, work.kept.items)
    await manager.update(Account, { id: accountId }, work.kept.counters)
    return { count: items.length, withoutCalendar }
  })
}

export const bringBack: SupportCommand = {
  help: "brings back items of deleted-items, named by their references. An event comes with the tasks that went with it, a series with the changed dates that you name",
  needs: ["account", "item"],
  takes: ["confirm"],
  run: async (tools, options) => {
    const { id } = await findAccount(tools, options.account!)
    const store = new SyncRepository(tools.dataSource)
    const { items, leftOut, restOfSeries } = choose(
      id,
      await loadDeletedItems(store, store.manager, id, new Date()),
      options.item!,
    )
    const describe = (item: DeletedItem) =>
      [
        referenceOf(id, item),
        kindNameOf(item),
        ...describePlace(id, item),
      ].join(", ")
    const hidden = await countHiddenDates(store, id, items)
    const isGo = isConfirmed(tools, options, [
      `Brings back ${items.length} items, on every device of this account:`,
      ...items.map(describe),
      ...(hidden > 0
        ? [`${hidden} dates that the person removed stay removed.`]
        : []),
      ...(restOfSeries.length > 0
        ? [
            `${restOfSeries.length} other deleted events of the same series are left out. Name the ones that the person wants too:`,
            ...restOfSeries.map((item) =>
              [describe(item), `deleted ${item.deletedAt.toISOString()}`].join(
                ", ",
              ),
            ),
          ]
        : []),
      ...(leftOut > 0
        ? [
            `${leftOut} other deleted tasks of the same event are left out: nothing shows that they went with it. Name them too if the person wants them.`,
          ]
        : []),
    ])
    if (!isGo) return
    const { count, withoutCalendar } = await bringItemsBack(
      tools.dataSource,
      id,
      options.item!,
    )
    tools.print(`Items brought back: ${count}`)
    if (withoutCalendar > 0)
      tools.print(
        `Calendars that the server no longer has: ${withoutCalendar}. The person adds them again in the app.`,
      )
  },
}
