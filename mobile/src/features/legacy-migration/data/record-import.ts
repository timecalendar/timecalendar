import {
  type DeviceWrite,
  newId,
  type Transaction,
  writeDeviceData,
} from "@/db"
import type {
  ImportRepository,
  MigrationRepository,
} from "@/db/legacy-migration"

import type { EntityCandidate, Row } from "./types"

type Texts = Record<string, string>

/** A calendar takes a subscription of its own: the old app had none. */
const toCalendar = (row: Row): DeviceWrite => {
  const { id, token, name, last_updated_at, created_at } = row as Texts
  return {
    do: "create",
    kind: "calendar",
    record: newId(),
    details: { awaitingClasses: true },
    fields: { name: name!, visible: row.visible === 1 },
    calendar: {
      id: id!,
      token: token!,
      name: name!,
      schoolName: row.school_name as string | null,
      schoolId: row.school_id as string | null,
      lastUpdatedAt: last_updated_at!,
      createdAt: created_at!,
    },
  }
}

/** A place or notes that the old app left empty were never filled. */
const toPersonalEvent = (row: Row): DeviceWrite => {
  const { uid, title, color, starts_at, ends_at, exported_at } = row as Texts
  const { location, description } = row as Record<string, string | null>
  return {
    do: "create",
    kind: "personalEvent",
    record: uid!,
    fields: {
      title: title!,
      color: color!,
      time: { startsAt: starts_at!, endsAt: ends_at! },
      ...(location != null && { location }),
      ...(description != null && { description }),
    },
    details: { exportedAt: exported_at! },
  }
}

const WRITES = {
  user_calendars: toCalendar,
  personal_events: toPersonalEvent,
}

/**
 * Writes the calendars and the events of the old app as data of the device: an
 * account does not take them for edits. The tasks come after them (task-import.ts).
 */
export function withRecordImport(
  repository: MigrationRepository,
): ImportRepository {
  let open: Transaction | undefined
  return {
    ...repository,
    transaction: (task) =>
      repository.transaction((tx) => {
        open = tx
        try {
          task(tx)
        } finally {
          open = undefined
        }
      }),
    applyEntity(candidate: EntityCandidate) {
      const { store, row } = candidate
      if (store === "checklist_items" || !open)
        throw new Error("MIGRATION_ENTITY_PATH")
      const result = repository.compareEntity(candidate)
      if (result !== "new") return result
      writeDeviceData([WRITES[store](row)], { tx: open })
      return "imported"
    },
  }
}
