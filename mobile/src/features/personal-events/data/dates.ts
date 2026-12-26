import {
  type DatedEvent,
  type DateOf,
  datesBetween,
  type DateMark,
  familyOf,
  findAgain,
  findDate,
  findShown,
  firstDate,
  givenDates,
  hasSeriesOf,
  intlClock,
  markReader,
  nextDate,
  readDateOf,
  readRepeat,
  type Repeat,
  type SeenDate,
  type ShownDate,
  stateOfSeen,
  type StudentClock,
  touches,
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

interface SortedRows {
  repeating: readonly PersonalEventRow[]
  others: readonly PersonalEventRow[]
}

const sorted = new WeakMap<readonly PersonalEventRow[], SortedRows>()

function sortRows(rows: readonly PersonalEventRow[]): SortedRows {
  const known = sorted.get(rows)
  if (known) return known
  const repeating: PersonalEventRow[] = []
  const others: PersonalEventRow[] = []
  for (const row of rows) (isInSeries(row) ? repeating : others).push(row)
  const read = { repeating, others }
  sorted.set(rows, read)
  return read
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
  const { repeating, others } = sortRows(rows)
  const read = { inSeries: withSeries(repeating.map(toDatedEvent)), others }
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

interface Range {
  from: Date
  to: Date
}

/** The dates of all the series between two instants, each with its row. */
interface KeptDates extends Range {
  dates: readonly { date: ShownDate<DatedRow>; row: PersonalEventRow }[]
}

const DAY_MS = 24 * 60 * 60 * 1000
/** Home, the reminders, the widgets and the tasks ask from the start of today, up to 30 days. */
const READ_AHEAD_MS = 35 * DAY_MS
/** The pages of the calendar around today, and those around a far week. */
const MAX_KEPT_RANGES = 3
/**
 * The six chunks of 28 days that the calendar can hold, and an hour for the clocks. Agenda
 * can ask for years: that is given back and not kept, or each small read goes through it.
 */
const MAX_KEPT_MS = 169 * DAY_MS

const covers = (one: Range, other: Range): boolean =>
  one.from <= other.from && one.to >= other.to

let kept: { content: string; ranges: readonly KeptDates[] } | undefined

/**
 * The dates of the series in a range, computed once for all the screens and services that
 * ask after a change. They are kept under everything they are made from: the whole row of
 * every series, part and changed date, and every mark. So nobody can get an old date, also
 * when a read comes before SQLite tells of a write. The hours come from the zone of each
 * rule: the zone of the student and the day only change the range.
 */
function seriesDatesIn(
  repeating: readonly PersonalEventRow[],
  marks: readonly DateMark[],
  range: Range,
): PersonalEventRow[] {
  // SQLite gives the same rows in another order for another range.
  const rows = [...repeating].sort((a, b) => (a.uid < b.uid ? -1 : 1))
  const content = JSON.stringify([rows, marks])
  if (kept?.content !== content) kept = { content, ranges: [] }
  let found = kept.ranges.find((one) => covers(one, range))
  if (!found) {
    const from = range.from
    const to = new Date(
      Math.max(range.to.getTime(), from.getTime() + READ_AHEAD_MS),
    )
    const events = withSeries(rows.map(toDatedEvent))
    const dates = datesBetween({ events, marks }, { from, to }, intlClock)
    found = {
      from,
      to,
      dates: dates.map((date) => ({ date, row: toRow(date) })),
    }
    if (to.getTime() - from.getTime() <= MAX_KEPT_MS) {
      const others = kept.ranges.filter((one) => !covers({ from, to }, one))
      kept = { content, ranges: [found, ...others].slice(0, MAX_KEPT_RANGES) }
    }
  }
  const shown: PersonalEventRow[] = []
  for (const { date, row } of found.dates)
    if (touches(date, range)) shown.push(row)
  return shown
}

/**
 * Every date that touches a range. The rows that do not repeat are given back as they
 * are: the read of the database already chose them. Without a series this costs nothing,
 * and the array stays the same one.
 */
export function datesInRange(
  stored: StoredEvents,
  range: Range,
): readonly PersonalEventRow[] {
  const { repeating, others } = sortRows(stored.rows)
  if (repeating.length === 0) return stored.rows
  return [...others, ...seriesDatesIn(repeating, stored.marks, range)]
}

/**
 * The same for rows that were just read, as the calendar does after each change: without
 * a series, nothing stays in memory. A screen that opens has no row before its first read,
 * so it must not empty what the others share.
 */
export function readDatesInRange(
  stored: StoredEvents,
  range: Range,
): readonly PersonalEventRow[] {
  if (!stored.rows.some(isInSeries)) kept = undefined
  return datesInRange(stored, range)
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

/** What a student knows of the date of a mark. */
export interface MarkedDay {
  /** The title that the date had. Null when it is not here, or nobody can tell. */
  name: string | null
  /** False once the date is back in its series. */
  isHidden: boolean
  /** The date is an event of its own: the student changed it, and did not remove it. */
  isReplaced: boolean
  /** When it showed in its series. Null when no rule that this version reads gives it. */
  startsAt: Date | null
}

/** By the id of the mark. */
export function markedDays(
  rows: readonly PersonalEventRow[],
  marks: readonly (typeof dateMarks.$inferSelect)[],
): ReadonlyMap<string, MarkedDay> {
  const events = split(rows).inSeries
  const read = markReader({ events, marks: [] }, intlClock)
  return new Map(
    marks.map((mark) => {
      const { event, isReplaced, date } = read(mark)
      return [
        mark.id,
        {
          name: event?.row.title ?? null,
          isHidden: mark.hidden,
          isReplaced,
          startsAt: date?.startsAt ?? null,
        },
      ]
    }),
  )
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

/**
 * A date as a screen shows it: what every later read and every write of it finds again. The
 * event and the start say which one it is, and the name only chooses the words.
 */
export interface DateOnScreen extends EventDate {
  /** The event did not repeat, or it is a changed date. */
  isOnce: boolean
  /** Half of its name: the first series of its family, or its own id when it has no day. */
  family: string
  /**
   * The date that an event was in its series, once that one gives its day no more. It is no
   * place to look for it, and says what is left when the event goes away.
   */
  partOf?: DateOf | null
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
  isOnce: !series || series.isOwn,
  family: day === undefined ? uid.trim() : (series?.family ?? uid.trim()),
  startsAt,
})

/** The date that a row shows, with all that the row says of its series. */
export function dateOfRow(row: PersonalEventRow): DateOnScreen {
  const { uid, day, series } = row
  const startsAt = isoToDate(row.startsAt)
  const date = toDateOnScreen({ uid, day, series, startsAt })
  return date.day === undefined && !row.repeat
    ? { ...date, partOf: readDateOf(readObject(row.partOf)) }
    : date
}

/** Whether both say the same of a date, for a screen that follows it. */
export const isSamePlace = (a: DateOnScreen, b: DateOnScreen): boolean =>
  a.uid === b.uid &&
  a.day === b.day &&
  a.isOnce === b.isOnce &&
  a.family === b.family &&
  a.startsAt.getTime() === b.startsAt.getTime()

/** The same for the shared rules. */
export const toSeenDate = ({
  uid,
  day,
  isOnce,
  family,
  partOf = null,
  startsAt,
}: DateOnScreen): SeenDate => ({
  event: uid.trim(),
  isOnce,
  shownAt: startsAt,
  name: day === undefined ? partOf : { event: family, day },
})

export const ofSeenDate = ({
  event,
  isOnce,
  shownAt,
  name,
}: SeenDate): DateOnScreen => ({
  uid: event,
  day: name?.day,
  isOnce,
  family: name?.event ?? event,
  startsAt: shownAt,
})

/** The events where a date on screen can be. Of two ids that differ by blanks, one alone. */
function contentAround({ rows, marks }: StoredEvents, uid: string) {
  const own = rowOf(rows, uid)
  const id = uid.trim()
  const events = split(rows).inSeries.filter(
    (event) => event.id !== id || event.row === own,
  )
  if (own && !isInSeries(own)) events.push(toDatedEvent(own))
  return { events, marks }
}

/**
 * The date that a screen shows already, where it is now. Never another date in its place.
 * `isAway`: it was missing, so only the very same one can come back.
 */
export function dateStillShown(
  stored: StoredEvents,
  last: DateOnScreen,
  zone: string,
  isAway = false,
): PersonalEventRow | undefined {
  const find = isAway ? findAgain : findShown
  const content = contentAround(stored, last.uid)
  const date = find(content, toSeenDate(last), studentClock(zone))
  if (!date) return undefined
  return isInSeries(date.event.row) ? toRow(date) : date.event.row
}

/** Whether the series of that date is there, with or without the date. */
export const isSeriesThere = (
  { rows }: Pick<StoredEvents, "rows">,
  last: DateOnScreen,
): boolean => hasSeriesOf({ events: rows.map(toDatedEvent) }, toSeenDate(last))

/** Whether something of that date still shows, so that the student can open it again. */
export const isStillThere = (
  stored: StoredEvents,
  last: DateOnScreen,
  zone: string,
): boolean =>
  stateOfSeen(
    contentAround(stored, last.uid),
    toSeenDate(last),
    studentClock(zone),
  ).is !== "gone"
