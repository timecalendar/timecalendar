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
import { trimmedChecklistEventUid } from "@/features/event-checklists/data"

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

// Upsert by uid — mirrors the Flutter `put` (one write path for create + edit).
// The uid is stored trimmed; saving a legacy whitespace-padded event replaces
// its padded row instead of leaving a duplicate beside the trimmed one, and every
// checklist item whose owner uid trims to it (however padded) is re-keyed to the
// trimmed uid in the same transaction so an edit never orphans them.
export async function upsert(event: PersonalEvent): Promise<void> {
  const uid = event.uid.trim()
  if (uid.length === 0) throw new TypeError("Personal event uid is empty")
  const row = eventToRow({ ...event, uid })
  const legacyUids = (await db.select().from(personalEvents))
    .map((candidate) => candidate.uid)
    .filter((stored) => stored !== uid && stored.trim() === uid)
  // Checklist items keep a legacy padded owner uid even once the event row
  // itself was stored trimmed (or padded differently).
  const ownedItems = await db
    .select({ eventUid: checklistItems.eventUid })
    .from(checklistItems)
    .where(eq(trimmedChecklistEventUid(), uid))
  const rekeyItems = ownedItems.some((item) => item.eventUid !== uid)
  if (legacyUids.length === 0 && !rekeyItems) {
    await db
      .insert(personalEvents)
      .values(row)
      .onConflictDoUpdate({ target: personalEvents.uid, set: row })
    return
  }
  db.transaction((tx) => {
    for (const stored of legacyUids)
      tx.delete(personalEvents).where(eq(personalEvents.uid, stored)).run()
    if (rekeyItems)
      tx.update(checklistItems)
        .set({ eventUid: uid })
        .where(eq(trimmedChecklistEventUid(), uid))
        .run()
    tx.insert(personalEvents)
      .values(row)
      .onConflictDoUpdate({ target: personalEvents.uid, set: row })
      .run()
  })
}

// A personal event's uid never comes back once deleted (unlike a synced uid a
// later sync may restore), so its checklist items are purged with it — in ONE
// synchronous transaction (`.run()` executors, as checklist reorder) so a crash
// can never leave orphaned checklist_items behind (G3-Mi4). The uid is trimmed
// like every other lookup, and a legacy whitespace-padded row (plus checklist
// items still keyed by its padded uid) is purged alongside the trimmed one.
export async function remove(uid: string): Promise<void> {
  const trimmed = uid.trim()
  if (trimmed.length === 0) return
  const storedUids = new Set<string>([trimmed])
  for (const row of await db.select().from(personalEvents)) {
    if (row.uid.trim() === trimmed) storedUids.add(row.uid)
  }
  db.transaction((tx) => {
    // Every item whose owner uid trims to this event's, however it is padded
    // (the event row may already be stored trimmed).
    tx.delete(checklistItems)
      .where(eq(trimmedChecklistEventUid(), trimmed))
      .run()
    for (const stored of storedUids)
      tx.delete(personalEvents).where(eq(personalEvents.uid, stored)).run()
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
