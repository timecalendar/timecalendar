import type { SyncWork } from "modules/sync/engine/sync-work"

/** The personal event a task belongs to, or null when it belongs to a class. */
export const eventOfTask = (fields: Record<string, unknown>): string | null =>
  (fields.owner as { personalEvent?: string } | undefined)?.personalEvent ??
  null

/** Loads the live tasks of these events. */
export const loadTasksOf = async (work: SyncWork, events: string[]) => {
  if (events.length === 0) return
  await work.loadWhere(
    `"kind" = 'task' AND "deletedAt" IS NULL
     AND "fields" #>> '{owner,personalEvent}' = ANY($2)`,
    [events],
  )
}
