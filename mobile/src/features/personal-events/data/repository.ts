import type { EventFields } from "@timecalendar/client-core/events"

import {
  and,
  dateMarks,
  dateToIso,
  db,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  lt,
  or,
  personalEvents,
  placeLearned,
  type Transaction,
  trimmedId,
  writeStudentEdits,
} from "@/db"

import {
  datesInRange,
  eventAtDate,
  isInSeries,
  type PersonalEventRow,
  seriesOf,
  storedEvents,
  type StoredEvents,
} from "./dates"
import { isReadOnly, isWholeSeries, RepeatingEventError } from "./read-only"
import { type PersonalEvent, rowToEvent } from "./types"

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
 * The event as this transaction writes it. What an account sent to an older version takes
 * its place first: the rule of an event can wait there since the update.
 */
const readSeriesOf = (tx: Transaction, uid: string) => {
  placeLearned(tx)
  return {
    series: seriesOf(withMarks(selectPersonalEventRow(uid, tx).all(), tx), uid),
  }
}

function refuseReadOnly(tx: Transaction, uid: string): void {
  if (isReadOnly(readSeriesOf(tx, uid))) throw new RepeatingEventError()
}

/** A task or an exam mark is on one date: never on the event that has them all. */
export function refuseWholeSeries(tx: Transaction, uid: string): void {
  if (isWholeSeries(readSeriesOf(tx, uid))) throw new RepeatingEventError()
}

/** Adds an event. A place or notes left empty were never filled. */
export async function create({
  uid,
  title,
  color,
  startsAt,
  endsAt,
  exportedAt,
  location,
  description,
}: PersonalEvent): Promise<void> {
  writeStudentEdits([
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
      },
      details: { exportedAt: dateToIso(exportedAt) },
    },
  ])
}

/**
 * Saves the fields that the student changed: another device, or another screen, can
 * have changed the others since. An event deleted meanwhile does not come back: the
 * save fails, and the form keeps what is typed.
 */
export async function change(
  uid: string,
  { time, ...fields }: Partial<EventFields>,
  now: Date = new Date(),
): Promise<void> {
  if (time === undefined && Object.keys(fields).length === 0) return
  const { records } = db.transaction((tx) => {
    refuseReadOnly(tx, uid)
    return writeStudentEdits(
      [
        {
          do: "change",
          kind: "personalEvent",
          record: uid,
          fields: {
            ...fields,
            ...(time && {
              time: {
                startsAt: dateToIso(time.startsAt),
                endsAt: dateToIso(time.endsAt),
              },
            }),
          },
          details: { exportedAt: dateToIso(now) },
        },
      ],
      { tx, now },
    )
  })
  if (records[0]?.outcome === "missing")
    throw new Error("The personal event is no longer there")
}

// A personal event's uid never comes back once deleted (unlike a synced uid a
// later sync may restore), so its tasks go with it, in the same write.
export async function remove(uid: string): Promise<void> {
  if (uid.trim().length === 0) return
  db.transaction((tx) => {
    refuseReadOnly(tx, uid)
    writeStudentEdits([{ do: "delete", kind: "personalEvent", record: uid }], {
      tx,
    })
  })
}

// The row of one event, also when an older version stored its id with spaces around it.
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
  datesInRange(withMarks(selectPersonalEventRowsInRange(range).all()), range)
