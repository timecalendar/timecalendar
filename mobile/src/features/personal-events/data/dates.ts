import {
  datesBetween,
  type DatedEvent,
  type DateMark,
  findDate,
  firstDate,
  intlClock,
  nextDate,
  type ShownDate,
} from "@timecalendar/client-core/events"

import {
  type dateMarks,
  dateToIso,
  isoToDate,
  type personalEvents,
  readJsonObject,
} from "@/db"
import type { EventDate } from "@/features/calendar/data"

// The dates of the events of the student. A row is stored once, and an event that repeats
// shows on many days: every screen gets rows from here, each at the hours of one date.
// The dates come from `client-core`, and nothing in the app computes one.

/** A stored event, at the hours of one of its dates when a read below gave it. */
export type PersonalEventRow = typeof personalEvents.$inferSelect &
  Pick<EventDate, "day">

/** What the database holds. An event that repeats comes with its whole family. */
export interface StoredEvents {
  rows: readonly PersonalEventRow[]
  marks: readonly DateMark[]
}

export const storedEvents = (
  rows: readonly PersonalEventRow[],
  marks: readonly (typeof dateMarks.$inferSelect)[],
): StoredEvents => ({
  rows,
  marks: marks.map(({ event, day, hidden }) => ({
    date: { event, day },
    hidden,
  })),
})

type DatedRow = DatedEvent & { row: PersonalEventRow }

/** A damaged text is a rule that this version does not understand: the first date shows. */
const readObject = (text: string | null): object | null =>
  text ? (readJsonObject(text) ?? {}) : null

const toDatedEvent = (row: PersonalEventRow): DatedRow => ({
  id: row.uid.trim(),
  time: { startsAt: isoToDate(row.startsAt), endsAt: isoToDate(row.endsAt) },
  repeat: readObject(row.repeat),
  partOf: readObject(row.partOf),
  row,
})

export const isInSeries = ({ repeat, partOf }: PersonalEventRow): boolean =>
  Boolean(repeat ?? partOf)

interface SplitRows {
  inSeries: readonly DatedRow[]
  others: readonly PersonalEventRow[]
}

const splits = new WeakMap<readonly PersonalEventRow[], SplitRows>()

/**
 * The events of the series, and the rows that do not repeat. Read once for each answer of
 * the database: a screen asks again for each letter of a search, and each new minute.
 */
function split(rows: readonly PersonalEventRow[]): SplitRows {
  const known = splits.get(rows)
  if (known) return known
  const inSeries: DatedRow[] = []
  const others: PersonalEventRow[] = []
  for (const row of rows)
    if (isInSeries(row)) inSeries.push(toDatedEvent(row))
    else others.push(row)
  const read = { inSeries, others }
  splits.set(rows, read)
  return read
}

/** An event at the hours of a date, which can be the one of an event that replaced it. */
const atDate = (
  row: PersonalEventRow,
  { day, startsAt, endsAt }: ShownDate<DatedRow>,
): PersonalEventRow => ({
  ...row,
  startsAt: dateToIso(startsAt),
  endsAt: dateToIso(endsAt),
  ...(day !== null && { day }),
})

const toRow = (date: ShownDate<DatedRow>): PersonalEventRow =>
  atDate(date.event.row, date)

/**
 * Every date that touches a range. The rows that do not repeat are given back as they
 * are: the read of the database already chose them. Without a series this costs nothing,
 * and the array stays the same one.
 */
export function datesInRange(
  stored: StoredEvents,
  range: { from: Date; to: Date },
): readonly PersonalEventRow[] {
  const { inSeries, others } = split(stored.rows)
  if (inSeries.length === 0) return stored.rows
  const content = { events: inSeries, marks: stored.marks }
  return [...others, ...datesBetween(content, range, intlClock).map(toRow)]
}

/**
 * Each event once, for the search and the exams: a series at its next date, or its last
 * one when it ended, and not at all when no date is left to it. A changed date stands for
 * its series, unless `hasOwnLine` says that it is shown apart: it then does not count for
 * the series.
 */
export function nextDates(
  stored: StoredEvents,
  now: Date,
  hasOwnLine: (changed: PersonalEventRow, series: PersonalEventRow) => boolean,
): readonly PersonalEventRow[] {
  const { inSeries, others } = split(stored.rows)
  if (inSeries.length === 0) return stored.rows
  const inTheirSeries = new Set<string>()
  const found = nextDate(
    { events: inSeries, marks: stored.marks },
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
  return [...others, ...[...dates].map(toRow)]
}

/**
 * Each event once, for the list of the student: a series is itself, at its next date or
 * its last one, and to come while a date is left, a changed one included. A changed date
 * also has a line of its own when its texts differ.
 */
export function listDates(
  stored: StoredEvents,
  now: Date,
): readonly PersonalEventRow[] {
  const { inSeries, others } = split(stored.rows)
  if (inSeries.length === 0) return stored.rows
  const inTheirSeries = new Set<string>()
  const found = nextDate(
    { events: inSeries, marks: stored.marks },
    now,
    intlClock,
    (changed, series) => {
      if (!hasOtherTexts(changed.row, series.row)) inTheirSeries.add(changed.id)
      return true
    },
  )
  const lines = inSeries.flatMap(({ id, row }) => {
    const date = inTheirSeries.has(id) ? undefined : found.get(id)
    return date ? atDate(row, date) : []
  })
  return [...others, ...lines]
}

interface FirstDates {
  /**
   * Every event at the hours of that date. It stays itself when a changed date is the
   * first. Without a date left, it is at its own time.
   */
  rows: readonly PersonalEventRow[]
  /** The date itself, by the id of each event of a series. Null when none is left. */
  shown: ReadonlyMap<string, EventDate | null>
}

/** The first date that still shows of each event of a series: its tasks are on that one. */
export function firstDates(stored: StoredEvents): FirstDates {
  const { inSeries, others } = split(stored.rows)
  const shown = new Map<string, EventDate | null>()
  if (inSeries.length === 0) return { rows: stored.rows, shown }
  const content = { events: inSeries, marks: stored.marks }
  const found = firstDate(content, intlClock)
  const dated = inSeries.map(({ id, row }) => {
    const date = found.get(id)
    shown.set(
      id,
      date ? { uid: date.event.id, day: date.day ?? undefined } : null,
    )
    return date ? atDate(row, date) : row
  })
  return { rows: [...others, ...dated], shown }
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
 * not repeat is found whatever the day. A series without a day, as in a link from before
 * days existed, answers with its first date that still shows.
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
  const content = { events: split(stored.rows).inSeries, marks: stored.marks }
  const date = findDate(content, { event: id, day }, intlClock)
  return date && toRow(date)
}
