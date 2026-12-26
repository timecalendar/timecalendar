import { createHash } from "node:crypto"
import { subDays } from "date-fns"
import { RETENTION_DELETED_ITEM_TEXTS_DAYS } from "config/constants"
import { keyOf, type SyncItem } from "modules/sync/engine/sync-item"
import { personalEventKind } from "modules/sync/kinds/personal-event.model"
import { SYNC_KINDS } from "modules/sync/kinds/sync-kinds.model"
import { eventOfTask } from "modules/sync/kinds/task-owner"
import { taskKind } from "modules/sync/kinds/task.model"
import {
  findAccount,
  type SupportCommand,
} from "modules/support/support-command"
import { describePlace } from "modules/support/series"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import type { EntityManager } from "typeorm"

/** A deleted item whose texts are still there. */
export type DeletedItem = SyncItem & { deletedAt: Date }

/**
 * How the operator names an item. The id of an item comes from a device, and a
 * device may put any text there: it is never printed. The version and the date
 * make it the name of this deletion: the command sent again brings nothing back
 * that the student deleted once more since. After a restore of the database a
 * version can be given twice, a date cannot.
 */
export const referenceOf = (
  accountId: string,
  item: Pick<DeletedItem, "kind" | "recordId" | "version" | "deletedAt">,
): string =>
  createHash("sha256")
    .update(
      `${accountId}\n${item.version}\n${item.deletedAt.toISOString()}\n${keyOf(item)}`,
    )
    .digest("hex")
    .slice(0, 12)

/** The name of a kind, or "other" for one this server does not know. */
export const kindNameOf = ({ kind }: Pick<SyncItem, "kind">): string =>
  SYNC_KINDS.some((known) => known.kind === kind) ? kind : "other"

/**
 * Those that can come back, the last deleted first. Not there: an item whose
 * texts were erased, a calendar merged into another one, and the marker of an id
 * the server never had.
 */
export const loadDeletedItems = async (
  store: SyncRepository,
  manager: EntityManager,
  accountId: string,
  now: Date,
): Promise<DeletedItem[]> => {
  const items = await store.loadItemsWhere(
    manager,
    accountId,
    `"deletedAt" > $2 AND "blankedAt" IS NULL AND "mergedInto" IS NULL
     AND "fields" <> '{}'`,
    [subDays(now, RETENTION_DELETED_ITEM_TEXTS_DAYS)],
  )
  return (items as DeletedItem[]).sort((a, b) => b.version - a.version)
}

/**
 * The deleted tasks of this event, and those the event took along. The deletion
 * of an event marks it, then its live tasks, with the next versions and the same
 * date. A deleted item never changes, so this proves which ones went with it.
 */
export const findTasksOf = (
  event: DeletedItem,
  deleted: readonly DeletedItem[],
): { all: DeletedItem[]; along: DeletedItem[] } => {
  if (event.kind !== personalEventKind.kind) return { all: [], along: [] }
  const all = deleted.filter(
    ({ kind, fields }) =>
      kind === taskKind.kind && eventOfTask(fields) === event.recordId,
  )
  const byVersion = new Map(all.map((task) => [task.version, task]))
  const along: DeletedItem[] = []
  for (let version = event.version + 1; ; version += 1) {
    const task = byVersion.get(version)
    if (task?.deletedAt.getTime() !== event.deletedAt.getTime()) break
    along.push(task)
  }
  return { all, along }
}

export const deletedItems: SupportCommand = {
  help: `lists what was deleted in the last ${RETENTION_DELETED_ITEM_TEXTS_DAYS} days and can come back, without its content`,
  needs: ["account"],
  run: async (tools, options) => {
    const { id } = await findAccount(tools, options.account!)
    const store = new SyncRepository(tools.dataSource)
    const deleted = await loadDeletedItems(store, store.manager, id, new Date())
    for (const item of deleted) {
      const { all, along } = findTasksOf(item, deleted)
      const apart = all.length - along.length
      const words = [
        referenceOf(id, item),
        kindNameOf(item),
        ...describePlace(id, item),
        `deleted ${item.deletedAt.toISOString()}`,
        ...(along.length > 0 ? [`${along.length} tasks went with it`] : []),
        ...(apart > 0 ? [`${apart} tasks of it were deleted apart`] : []),
      ]
      tools.print(words.join(", "))
    }
    tools.print(`Items that can come back: ${deleted.length}`)
  },
}
