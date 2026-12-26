import {
  datesBetween,
  type DatedEvent,
  type DateMark,
  familyOf,
  findDate,
  findShown,
  firstDate,
  givenDates,
  intlClock,
  nextDate,
  readRepeat,
  type Repeat,
  type SeenDate,
  type ShownDate,
  type StudentClock,
  unsureDates,
} from "@timecalendar/client-core/events"
import { formatInTimeZone } from "date-fns-tz"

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

/** What the screens say of an event that repeats, or of one date of it. */
export interface EventSeries {
  /** Null when this version cannot read the rule: only the first date shows. */
  rule: Repeat | null
  /** This date is an event of its own, which can have tasks. */
  isOwn: boolean
  /** Its texts or its hours are not those of the series. A task alone changes nothing. */
  isChanged: boolean
  /** The first series of its family. With the day, it is the name of a date. */
  family: string
}

/** A stored event, at the hours of one of its dates when a read below gave it. */
export type PersonalEventRow = typeof personalEvents.$inferSelect &
  Pick<EventDate, "day"> & {
    /** Not there for an event that shows once. */
    series?: EventSeries | undefined
  }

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

/**
 * The row of an id. An older version could store two events whose ids differ by blanks
 * alone: every read of one event takes the one that an edit would reach, the exact id.
 */
export function rowOf(
  rows: readonly PersonalEventRow[],
  uid: string,
): PersonalEventRow | undefined {
  const id = uid.trim()
  return (
    rows.find((row) => row.uid === id) ??
    rows.find((row) => row.uid.trim() === id)
  )
}

type DatedRow = DatedEvent &
  Pick<PersonalEventRow, "series"> & { row: PersonalEventRow }

/** A damaged text is a rule that this version does not understand: the first date shows. */
const readObject = (text: string | null): object | null =>
  text ? (readJsonObject(text) ?? {}) : null

/** The rule that `client-core` understands. Null when a newer version wrote it. */
export const readRule = (repeat: object): Repeat | null =>
  readRepeat(repeat, intlClock)

/** As the shared rules read it. */
export const toDatedEvent = (row: PersonalEventRow): DatedRow => ({
  id: row.uid.trim(),
  time: { startsAt: isoToDate(row.startsAt), endsAt: isoToDate(row.endsAt) },
  repeat: readObject(row.repeat),
  partOf: readObject(row.partOf),
  row,
})

export const isInSeries = ({ repeat, partOf }: PersonalEventRow): boolean =>
  Boolean(repeat ?? partOf)

/** Whether a list of titles shows a changed date apart from its series. */
export const hasOtherTexts = (
  a: PersonalEventRow,
  b: PersonalEventRow,
): boolean =>
  a.title !== b.title ||
  (a.location ?? "") !== (b.location ?? "") ||
  (a.description ?? "") !== (b.description ?? "")

/**
 * The events with what is said of their series. An event that shows once has nothing, and
 * neither does a changed date once its series does not give its day any more. A series that
 * this version cannot read may still give it: deleted alone, it would come back elsewhere.
 */
function withSeries(events: readonly DatedRow[]): DatedRow[] {
  const rules = new Map<string, Repeat | null>()
  for (const { id, repeat } of events)
    if (repeat) rules.set(id, readRule(repeat))
  const content = { events, marks: [] }
  const given = givenDates(content, intlClock)
  const unsure = unsureDates(content, intlClock)
  return events.map((event) => {
    const { id, row, time } = event
    const family = familyOf(event)
    const date = given.get(id)
    const rule = rules.get(date ? date.event.id : id)
    if (rule === undefined)
      return unsure.has(id)
        ? {
            ...event,
            series: { rule: null, isOwn: true, isChanged: false, family },
          }
        : event
    const isChanged =
      date !== undefined &&
      (hasOtherTexts(row, date.event.row) ||
        time.startsAt.getTime() !== date.startsAt.getTime() ||
        time.endsAt.getTime() !== date.endsAt.getTime())
    const isOwn = date !== undefined
    return { ...event, series: { rule, isOwn, isChanged, family } }
  })
}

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
  const read = { inSeries: withSeries(inSeries), others }
  splits.set(rows, read)
  return read
}

/** An event at the hours of a date, which can be the one of an event that replaced it. */
const atDate = (
  { row, series }: DatedRow,
  { day, startsAt, endsAt }: ShownDate<DatedRow>,
): PersonalEventRow => ({
  ...row,
  ...(series && { series }),
  startsAt: dateToIso(startsAt),
  endsAt: dateToIso(endsAt),
  ...(day !== null && { day }),
})

const toRow = (date: ShownDate<DatedRow>): PersonalEventRow =>
  atDate(date.event, date)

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
  const lines = inSeries.flatMap((event) => {
    const date = inTheirSeries.has(event.id) ? undefined : found.get(event.id)
    return date ? atDate(event, date) : []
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
  const dated = inSeries.map((event) => {
    const { id, row } = event
    const date = found.get(id)
    shown.set(
      id,
      date ? { uid: date.event.id, day: date.day ?? undefined } : null,
    )
    return date ? atDate(event, date) : row
  })
  return { rows: [...others, ...dated], shown }
}

/**
 * The dates of the series that can have tasks: the first one that shows of each series, and
 * each changed date.
 */
export function datesForTasks({
  rows,
  marks,
}: StoredEvents): readonly PersonalEventRow[] {
  const { inSeries } = split(rows)
  if (inSeries.length === 0) return []
  const found = firstDate({ events: inSeries, marks }, intlClock)
  return [...new Set(found.values())].map(toRow)
}

/** What is said of the series of an event as it is stored. */
export function seriesOf(
  { rows }: StoredEvents,
  uid: string,
): EventSeries | undefined {
  const own = rowOf(rows, uid)
  return split(rows).inSeries.find(({ row }) => row === own)?.series
}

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
  const own = rowOf(stored.rows, id)
  if (own && !isInSeries(own)) return own
  const content = { events: split(stored.rows).inSeries, marks: stored.marks }
  const date = findDate(content, { event: id, day }, intlClock)
  return date && toRow(date)
}

/** The hours of the rules, and the days as this student sees them. */
export const studentClock = (zone: string): StudentClock => {
  const dayOf = (date: Date) => formatInTimeZone(date, zone, "yyyy-MM-dd")
  return { clock: intlClock, isSameDay: (a, b) => dayOf(a) === dayOf(b) }
}

/** A date as a screen shows it: what every later read and every write of it names. */
export interface DateOnScreen extends EventDate {
  /** Half of its name: the first series of its family, or its own id when it has no day. */
  family: string
  startsAt: Date
}

export const toDateOnScreen = ({
  uid,
  day,
  series,
  startsAt,
}: EventDate & {
  series?: EventSeries | undefined
  startsAt: Date
}): DateOnScreen => ({
  uid,
  day,
  family: day === undefined ? uid.trim() : (series?.family ?? uid.trim()),
  startsAt,
})

/** The same for the shared rules. */
export const toSeenDate = ({
  uid,
  day,
  family,
  startsAt,
}: DateOnScreen): SeenDate => ({
  open: { event: uid.trim(), day: day ?? null },
  family,
  shownAt: startsAt,
})

export const ofSeenDate = ({
  open: { event, day },
  family,
  shownAt,
}: SeenDate): DateOnScreen => ({
  uid: event,
  day: day ?? undefined,
  family,
  startsAt: shownAt,
})

/** The date that a screen shows already, where it is now. Never another date in its place. */
export function dateStillShown(
  { rows, marks }: StoredEvents,
  last: DateOnScreen,
): PersonalEventRow | undefined {
  const own = rowOf(rows, last.uid)
  const once = own && !isInSeries(own) ? [toDatedEvent(own)] : []
  const content = { events: [...split(rows).inSeries, ...once], marks }
  const date = findShown(content, toSeenDate(last), { clock: intlClock })
  if (!date) return undefined
  return date.event === once[0] ? own : toRow(date)
}
