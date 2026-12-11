import {
  and,
  checklistItems,
  db,
  eq,
  gt,
  gte,
  lt,
  or,
  personalEvents,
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

export async function getById(uid: string): Promise<PersonalEvent | undefined> {
  const rows = await db
    .select()
    .from(personalEvents)
    .where(eq(personalEvents.uid, uid))
  const row = rows[0]
  return row ? rowToEvent(row) : undefined
}

// Upsert by uid — mirrors the Flutter `put` (one write path for create + edit).
export async function upsert(event: PersonalEvent): Promise<void> {
  const row = eventToRow(event)
  await db
    .insert(personalEvents)
    .values(row)
    .onConflictDoUpdate({ target: personalEvents.uid, set: row })
}

// A personal event's uid never comes back once deleted (unlike a synced uid a
// later sync may restore), so its checklist items are purged with it — in ONE
// synchronous transaction (`.run()` executors, as checklist reorder) so a crash
// can never leave orphaned checklist_items behind (G3-Mi4).
export async function remove(uid: string): Promise<void> {
  db.transaction((tx) => {
    tx.delete(checklistItems).where(eq(checklistItems.eventUid, uid)).run()
    tx.delete(personalEvents).where(eq(personalEvents.uid, uid)).run()
  })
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
