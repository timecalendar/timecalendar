import {
  datesBetween,
  type DatedEvent,
  type DateMark,
  findDate,
  intlClock,
  nextDate,
  type ShownDate,
} from "@timecalendar/client-core/events"

import { dateToIso, isoToDate, type personalEvents } from "@/db"
import type { EventDate } from "@/features/calendar/data"

// The dates of the events of the student. A row is stored once, and an event that repeats
// shows on many days: every screen gets rows from here, each at the hours of one date.
// The dates come from `client-core`, and nothing in the app computes one.
//
// No row repeats yet: `repeat`, `partOf` and the marks have no column. Once they have one,
// `PersonalEventRow`, `storedEvents` and `toDatedEvent` read them here, and the queries of
// `repository.ts` that say so give the whole family of a series.

/** A stored event, at the hours of one of its dates when a read below gave it. */
export type PersonalEventRow = typeof personalEvents.$inferSelect &
  Pick<DatedEvent, "repeat" | "partOf"> &
  Pick<EventDate, "day">

/** What the database holds. An event that repeats comes with its whole family. */
export interface StoredEvents {
  rows: readonly PersonalEventRow[]
  marks: readonly DateMark[]
}

const NO_MARKS: readonly DateMark[] = []

export const storedEvents = (
  rows: readonly PersonalEventRow[],
): StoredEvents => ({ rows, marks: NO_MARKS })

type DatedRow = DatedEvent & { row: PersonalEventRow }

const toDatedEvent = (row: PersonalEventRow): DatedRow => ({
  id: row.uid.trim(),
  time: { startsAt: isoToDate(row.startsAt), endsAt: isoToDate(row.endsAt) },
  repeat: row.repeat,
  partOf: row.partOf,
  row,
})

export const isInSeries = ({ repeat, partOf }: PersonalEventRow): boolean =>
  Boolean(repeat ?? partOf)

const contentOf = ({ rows, marks }: StoredEvents) => ({
  events: rows.flatMap((row) => (isInSeries(row) ? toDatedEvent(row) : [])),
  marks,
})

const toRow = ({
  event,
  day,
  startsAt,
  endsAt,
}: ShownDate<DatedRow>): PersonalEventRow => ({
  ...event.row,
  startsAt: dateToIso(startsAt),
  endsAt: dateToIso(endsAt),
  ...(day !== null && { day }),
})

/**
 * Every date that touches a range. The rows that do not repeat are given back as they
 * are: the read of the database already chose them. Without a series this costs nothing,
 * and the array stays the same one.
 */
export function datesInRange(
  stored: StoredEvents,
  range: { from: Date; to: Date },
): readonly PersonalEventRow[] {
  if (!stored.rows.some(isInSeries)) return stored.rows
  return [
    ...stored.rows.filter((row) => !isInSeries(row)),
    ...datesBetween(contentOf(stored), range, intlClock).map(toRow),
  ]
}

/**
 * Each event once: a series at its next date, or its last one when it ended, and not at
 * all when no date is left to it. A changed date stands for its series, unless
 * `hasOwnLine` says that the list shows it apart.
 */
export function nextDates(
  stored: StoredEvents,
  now: Date,
  hasOwnLine: (changed: PersonalEventRow, series: PersonalEventRow) => boolean,
): readonly PersonalEventRow[] {
  if (!stored.rows.some(isInSeries)) return stored.rows
  const inTheirSeries = new Set<string>()
  const found = nextDate(
    contentOf(stored),
    now,
    intlClock,
    (changed, series) => {
      if (hasOwnLine(changed.row, series.row)) return false
      inTheirSeries.add(changed.id)
      return true
    },
  )
  // One changed date can be the next one of two series: it is one line.
  const dates = new Set<ShownDate<DatedRow>>()
  for (const [id, date] of found) if (!inTheirSeries.has(id)) dates.add(date)
  return [
    ...stored.rows.filter((row) => !isInSeries(row)),
    ...[...dates].map(toRow),
  ]
}

/** Whether a list of titles shows a changed date apart from its series. */
export const hasOtherTexts = (
  a: PersonalEventRow,
  b: PersonalEventRow,
): boolean =>
  a.title !== b.title ||
  (a.location ?? "") !== (b.location ?? "") ||
  (a.description ?? "") !== (b.description ?? "")

/**
 * The event that a link, a reminder or the widget names, at its date. An event that does
 * not repeat is found whatever the day. A series without a day answers with its first
 * date that still shows: so do its tasks, and a link from before days existed.
 */
export function eventAtDate(
  stored: StoredEvents,
  { uid, day }: EventDate,
): PersonalEventRow | undefined {
  const id = uid.trim()
  const own =
    stored.rows.find((row) => row.uid === id) ??
    stored.rows.find((row) => row.uid.trim() === id)
  if (own && !isInSeries(own)) return own
  const date = findDate(contentOf(stored), { event: id, day }, intlClock)
  return date && toRow(date)
}
