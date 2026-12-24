import { type MigrationRepository, rowsEqual } from "@/db/legacy-migration"
import {
  type ImportedTask,
  importTasks,
} from "@/features/event-checklists/data"

import type { EntityCandidate, Row } from "./types"

const toTask = (row: Row): ImportedTask => ({
  uuid: row.uuid as string,
  eventUid: row.event_uid as string,
  text: row.content as string,
  done: row.is_checked === 1,
  order: row.order as number,
  createdAt: row.created_at as string | null,
  updatedAt: row.updated_at as string | null,
  deletedAt: row.deleted_at as string | null,
})

/**
 * The tasks of the old app wait for the end of the transaction. Their events are
 * written by then, and one write keeps the order of each list.
 */
export function withTaskImport(
  repository: MigrationRepository,
): MigrationRepository {
  const waiting = new Map<string, EntityCandidate>()
  return {
    ...repository,
    transaction: (task) =>
      repository.transaction((tx) => {
        waiting.clear()
        task(tx)
        importTasks(
          tx,
          [...waiting.values()].map(({ row }) => toTask(row)),
        )
      }),
    applyEntity(candidate) {
      if (candidate.store !== "checklist_items")
        return repository.applyEntity(candidate)
      const existing =
        waiting.get(candidate.id)?.row ?? repository.readEntity(candidate)
      if (existing)
        return rowsEqual(existing, candidate.row)
          ? "already_present"
          : "id_conflict"
      waiting.set(candidate.id, candidate)
      return "imported"
    },
  }
}
