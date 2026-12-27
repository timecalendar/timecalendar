import {
  and,
  dateMarks,
  dateToIso,
  db,
  eq,
  eventOfPartOf,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  personalEvents,
  type Transaction,
  trimmedId,
  writeStudentEdits,
} from "@/db"

import {
  eventAtDate,
  isInSeries,
  type PersonalEventRow,
  readDatesInRange,
  storedEvents,
  type StoredEvents,
} from "./dates"
import { type NewPersonalEvent, type PersonalEvent, rowToEvent } from "./types"

// Async CRUD over the @/db seam — a module of functions, no class (R-2,
// mirroring Settings' prefs store). Imports {db}, the table, and the query
// operators from @/db only; never drizzle-orm directly (lint-enforced). The
// mappers convert at the row↔domain boundary.

// Every series with the dates that an event replaced. Which dates a series shows depends on
// all of them, also on those that are elsewhere: each read of a part asks for this too.
// Two lists of ids and not a test of the columns: SQLite then uses the two small indexes,
// and goes on finding the rest by its hours.
const inSeries = () => {
  const idsWhere = (condition: ReturnType<typeof isNotNull>) =>
    db.select({ uid: personalEvents.uid }).from(personalEvents).where(condition)
  return or(
    inArray(personalEvents.uid, idsWhere(isNotNull(personalEvents.repeat))),
    inArray(personalEvents.uid, idsWhere(isNotNull(personalEvents.partOf))),
  )
}

// The events that a changed date names, also when they repeat no more: "Never" on the first
// date keeps that event beside the changed one, and an edit of one looks for the other. A
// read of a range does not ask for it, or the event would show outside of its days.
const isNamed = () =>
  inArray(
    trimmedId(personalEvents.uid),
    db
      .select({ event: eventOfPartOf(personalEvents.partOf) })
      .from(personalEvents)
      .where(isNotNull(personalEvents.partOf)),
  )

/** The dates that the student removed from their series. */
export const selectDateMarks = (reader: Pick<Transaction, "select"> = db) =>
  reader.select().from(dateMarks)

/** The marks of these events, for a read that is not a live one. */
export const withMarks = (
  rows: readonly PersonalEventRow[],
  reader?: Pick<Transaction, "select">,
): StoredEvents =>
  storedEvents(rows, rows.some(isInSeries) ? selectDateMarks(reader).all() : [])

export async function findAll(): Promise<PersonalEvent[]> {
  const rows = await db.select().from(personalEvents)
  return rows.map(rowToEvent)
}

// Uids are trimmed on write and on lookup — the decoder trims them too, so the
// rendered event id is always the trimmed uid. A legacy row stored with a
// whitespace-padded uid is still found by its trimmed uid (a fallback scan:
// the table is small and the miss path is rare).
//
// It has the hours of the date that is asked: the form opened from a date shows them.
export async function getById(
  uid: string,
  day?: string,
): Promise<PersonalEvent | undefined> {
  const trimmed = uid.trim()
  if (trimmed.length === 0) return undefined
  const [own]: PersonalEventRow[] = await db
    .select()
    .from(personalEvents)
    .where(eq(personalEvents.uid, trimmed))
  const row =
    own && !isInSeries(own)
      ? own
      : eventAtDate(withMarks(await db.select().from(personalEvents)), {
          uid: trimmed,
          day,
        })
  return row && rowToEvent(row)
}

/**
 * Adds an event. A place or notes left empty were never filled. When `check` throws,
 * nothing is written.
 */
export async function create(
  {
    uid,
    title,
    color,
    startsAt,
    endsAt,
    exportedAt,
    location,
    description,
    repeat,
  }: NewPersonalEvent,
  check?: (tx: Transaction) => void,
): Promise<void> {
  writeStudentEdits(
    [
      {
        do: "create",
        kind: "personalEvent",
        record: uid,
        fields: {
          title,
          color,
          time: { startsAt: dateToIso(startsAt), endsAt: dateToIso(endsAt) },
          ...(location !== undefined && { location }),
          ...(description !== undefined && { description }),
          ...(repeat && { repeat }),
        },
        details: { exportedAt: dateToIso(exportedAt) },
      },
    ],
    check && { check },
  )
}

// The row of one event, also when an older version stored its id with spaces around it.
// Every series comes with it, and the events that the changed dates name.
export function selectPersonalEventRow(
  uid: string,
  reader: Pick<Transaction, "select"> = db,
) {
  const trimmed = uid.trim()
  return reader
    .select()
    .from(personalEvents)
    .where(
      or(
        eq(personalEvents.uid, trimmed),
        eq(trimmedId(personalEvents.uid), trimmed),
        inSeries(),
        isNamed(),
      ),
    )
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
      or(
        and(
          lt(personalEvents.startsAt, toIso),
          or(
            gt(personalEvents.endsAt, fromIso),
            gte(personalEvents.startsAt, fromIso),
          ),
        ),
        inSeries(),
      ),
    )
}

/** The dates of a range, at once and not with a promise, for the pages of the calendar. */
export const readPersonalEventRowsInRange = (range: { from: Date; to: Date }) =>
  readDatesInRange(
    withMarks(selectPersonalEventRowsInRange(range).all()),
    range,
  )

/**
 * The events that end before they start, while one of their two days is in the range. The
 * app does not write one, but an import can.
 */
export const readWrongPersonalEventRowsInRange = (range: {
  from: Date
  to: Date
}): PersonalEventRow[] =>
  db
    .select()
    .from(personalEvents)
    .where(
      and(
        gt(personalEvents.startsAt, personalEvents.endsAt),
        gte(personalEvents.startsAt, range.from.toISOString()),
        lt(personalEvents.endsAt, range.to.toISOString()),
        isNull(personalEvents.repeat),
        isNull(personalEvents.partOf),
      ),
    )
    .all()
