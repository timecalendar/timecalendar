import {
  and,
  db,
  eq,
  gt,
  gte,
  lt,
  or,
  personalEvents,
  readRecord,
  writeStudentEdits,
} from "@/db"

import { eventToRow, type PersonalEvent, rowToEvent } from "./types"

// Async CRUD over the @/db seam — a module of functions, no class (R-2,
// mirroring Settings' prefs store). Imports {db}, the table, and the query
// operators from @/db only; never drizzle-orm directly (lint-enforced). The
// mappers convert at the row↔domain boundary.
//
// CI proves the query shape + the mapping against the mocked seam (D8); real
// table materialization is on-device (the Maestro launch runs the migration).

export async function findAll(): Promise<PersonalEvent[]> {
  const rows = await db.select().from(personalEvents)
  return rows.map(rowToEvent)
}

// Uids are trimmed on write and on lookup — the decoder trims them too, so the
// rendered event id is always the trimmed uid. A legacy row stored with a
// whitespace-padded uid is still found by its trimmed uid (a fallback scan:
// the table is small and the miss path is rare).
export async function getById(uid: string): Promise<PersonalEvent | undefined> {
  const trimmed = uid.trim()
  if (trimmed.length === 0) return undefined
  const rows = await db
    .select()
    .from(personalEvents)
    .where(eq(personalEvents.uid, trimmed))
  const row =
    rows[0] ??
    (await db.select().from(personalEvents)).find(
      (candidate) => candidate.uid.trim() === trimmed,
    )
  return row ? rowToEvent(row) : undefined
}

// One write path for create and edit. An event of the old app stored with a padded uid
// becomes one trimmed row, with its tasks, and an exam mark stays: this form does not
// have it.
export async function upsert(event: PersonalEvent): Promise<void> {
  const uid = event.uid.trim()
  if (uid.length === 0) throw new TypeError("Personal event uid is empty")
  const { title, color, startsAt, endsAt, exportedAt, location, description } =
    eventToRow({ ...event, uid })
  // An empty field says "emptied" on an event that exists, and nothing on a new one.
  const isNew = readRecord("personalEvent", uid) === undefined
  writeStudentEdits([
    {
      do: "create",
      kind: "personalEvent",
      record: uid,
      fields: {
        title,
        color,
        time: { startsAt, endsAt },
        ...(location || !isNew ? { location: location ?? null } : {}),
        ...(description || !isNew ? { description: description ?? null } : {}),
      },
      details: { exportedAt },
    },
  ])
}

// A personal event's uid never comes back once deleted (unlike a synced uid a
// later sync may restore), so its tasks go with it, in the same write.
export async function remove(uid: string): Promise<void> {
  if (uid.trim().length === 0) return
  writeStudentEdits([{ do: "delete", kind: "personalEvent", record: uid }])
}

// Half-open intersection with [from, to), plus point events starting inside it.
export function selectPersonalEventRowsInRange(range: {
  from: Date
  to: Date
}) {
  const fromIso = range.from.toISOString()
  const toIso = range.to.toISOString()
  return db
    .select()
    .from(personalEvents)
    .where(
      // One range bound on `starts_at` so `personal_events_range_idx`
      // (starts_at, ends_at) serves the scan; the `gte` arm keeps a
      // zero-duration point event starting exactly at `from`.
      and(
        lt(personalEvents.startsAt, toIso),
        or(
          gt(personalEvents.endsAt, fromIso),
          gte(personalEvents.startsAt, fromIso),
        ),
      ),
    )
}
