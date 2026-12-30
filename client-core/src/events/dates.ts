import { type Day, DAY_MS, dayOfNumber, isDay, numberOfDay } from "./days"
import {
  covers,
  type DatedContent,
  type DatedEvent,
  familyOf,
  gives,
  nameOf,
  openContent,
  readDateOf,
  type OpenContent,
  type Series,
  type ShownDate,
} from "./families"
import { type DateOf, daysOfRule } from "./repeat"
import type { ZoneClock } from "./zones"

/** An event without a length counts when it starts. */
export const isOver = <E extends DatedEvent>(
  { startsAt, endsAt }: ShownDate<E>,
  instant: Date,
) => endsAt <= instant && startsAt < instant

const isStarted = <E extends DatedEvent>(
  { startsAt }: ShownDate<E>,
  instant: Date,
) => startsAt <= instant

const compareTexts = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)

/** At the same minute by name, then by id: an undo gives new ids and the same names. */
export const byStart = <E extends DatedEvent>(
  a: ShownDate<E>,
  b: ShownDate<E>,
) =>
  a.startsAt.getTime() - b.startsAt.getTime() ||
  compareTexts(a.day ?? "", b.day ?? "") ||
  compareTexts(a.event.id, b.event.id)

/** The date that a series gives on a day on screen. Whether it gives one is not asked. */
export function dateOn<E extends DatedEvent>(
  { event, repeat, clock, start, end, length }: Series<E>,
  number: number,
  day: Day = nameOf(repeat, number),
): ShownDate<E> {
  const startsAt = clock.instantOf(number * DAY_MS + start)
  const endsAt = clock.instantOf(number * DAY_MS + end)
  return {
    event,
    day,
    startsAt: new Date(startsAt),
    // An hour that the clock skips or shows twice can bring the end before the start.
    endsAt: new Date(endsAt > startsAt ? endsAt : startsAt + length),
  }
}

/** The dates of a series between two days on screen, those of other events left out. */
export function* datesOf<E extends DatedEvent>(
  series: Series<E>,
  first: number,
  last: number,
  order: "forwards" | "backwards" = "forwards",
): Generator<ShownDate<E>, void> {
  const { repeat, hidden } = series
  const hasHidden = hidden.size > 0
  for (const number of daysOfRule(
    repeat,
    Math.max(first, series.first),
    Math.min(last, series.last),
    order,
  )) {
    const day = nameOf(repeat, number)
    if (!hasHidden || !hidden.has(day)) yield dateOn(series, number, day)
  }
}

/** The first day whose date can still be going on. A clock never jumps by more than a day. */
const firstDayAt = <E extends DatedEvent>(
  { clock, end }: Series<E>,
  instant: Date,
) => Math.floor((clock.shownAt(instant.getTime()) - end) / DAY_MS) - 1

const lastDayAt = <E extends DatedEvent>(
  { clock, start }: Series<E>,
  instant: Date,
) => Math.floor((clock.shownAt(instant.getTime()) - start) / DAY_MS) + 1

/** Whether a date shows in a range: what goes on when it starts, and not what ends there. */
export const touches = <E extends DatedEvent>(
  date: ShownDate<E>,
  { from, to }: { from: Date; to: Date },
): boolean => date.startsAt < to && !isOver(date, from)

/**
 * Every date to show that touches a range, in order: those of the series, and the
 * events that do not repeat. A range far from the start of a series costs the same.
 */
export function datesBetween<E extends DatedEvent>(
  content: DatedContent<E>,
  range: { from: Date; to: Date },
  clock: ZoneClock,
): ShownDate<E>[] {
  const { series, alone } = openContent(content, clock)
  const dates = [...alone]
  const { from, to } = range
  for (const one of series)
    for (const date of datesOf(one, firstDayAt(one, from), lastDayAt(one, to)))
      dates.push(date)
  return dates.filter((date) => touches(date, range)).sort(byStart)
}

/**
 * Where each event stands in a list that shows it once: by its id, its next date, the one
 * going on included, or its last one when all are over. An event is missing when no date
 * is left to it. A changed date has its own line, and counts for its series too, unless
 * `counts` says no: the search shows it apart from a series that has another title.
 * `toCome` passes over the dates that started, for a list of what comes next.
 */
export function nextDate<E extends DatedEvent>(
  content: DatedContent<E>,
  now: Date,
  clock: ZoneClock,
  counts: (changed: E, series: E) => boolean = () => true,
  { toCome = false }: { toCome?: boolean | undefined } = {},
): Map<string, ShownDate<E>> {
  const isPast = toCome ? isStarted : isOver
  const { series, alone } = openContent(content, clock)
  const found = new Map(alone.map((date) => [date.event.id, date]))
  for (const one of series) {
    const changed = one.changed.filter(({ event }) => counts(event, one.event))
    const date = nextOf(one, changed, now, isPast) ?? lastOf(one, changed)
    if (date) found.set(one.event.id, date)
  }
  return found
}

/**
 * Each event at its first date that still shows, by its id: the date that `findDate` gives
 * without a day. One pass for them all. An event is missing when no date is left to it.
 */
export function firstDate<E extends DatedEvent>(
  content: DatedContent<E>,
  clock: ZoneClock,
): Map<string, ShownDate<E>> {
  const { series, alone } = openContent(content, clock)
  const found = new Map(alone.map((date) => [date.event.id, date]))
  for (const one of series) {
    const date = firstOf(one)
    if (date) found.set(one.event.id, date)
  }
  return found
}

/**
 * What a series gives for each date that the student changed, by the id of the event that
 * replaces it: the series and the hours that this date would have. A changed date that no
 * rule gives any more, or that two series give, is an ordinary event, and is not here.
 */
export function givenDates<E extends DatedEvent>(
  content: DatedContent<E>,
  clock: ZoneClock,
): Map<string, ShownDate<E>> {
  const { series } = openContent(content, clock)
  const found = new Map<string, ShownDate<E>>()
  for (const one of series)
    for (const { event, day } of one.changed)
      if (day !== null)
        found.set(event.id, dateOn(one, numberOfDay(day) + one.repeat.shift))
  return found
}

const keyOf = ({ event, day }: DateOf) => `${day} ${event}`

/** What a mark says to a student. A mark alone only has the name of a date. */
export type MarkedDate<E extends DatedEvent> = {
  /**
   * The part of the series that covers the date, whose title is the one that the student
   * saw there. Null when it is gone or ended before, or when nobody can say which part it
   * is: no title is better than the one of another activity.
   */
  event: E | null
  /**
   * The day and the hours that the series would give, which are not those of the name once
   * it was moved. Null when no rule that this version can read gives this date.
   */
  date: ShownDate<E> | null
  /** The day of `date` on screen, by the clock of its rule. */
  dayOnScreen: Day | null
  /** An event of its own holds the date: the student changed it, and did not remove it. */
  isReplaced: boolean
}

const only = <T>(items: readonly T[]): T | undefined =>
  items.length === 1 ? items[0] : undefined

/** Reads the marks of these events, however many: the series are opened once. */
export function markReader<E extends DatedEvent>(
  content: DatedContent<E>,
  clock: ZoneClock,
): (name: DateOf) => MarkedDate<E> {
  const { series, isUnread } = openContent(content, clock)
  const families = new Map<string, Series<E>[]>()
  for (const one of series) {
    const parts = families.get(one.family)
    if (parts) parts.push(one)
    else families.set(one.family, [one])
  }
  const replaced = new Set(
    content.events.flatMap(({ repeat, partOf }) => {
      const name = repeat ? null : readDateOf(partOf)
      return name ? [keyOf(name)] : []
    }),
  )
  return (name) => {
    const parts = isUnread(name) ? [] : (families.get(name.event) ?? [])
    const covering = parts.filter((part) => covers(part, name.day))
    // Two parts can start on one day. Then the one that gives the date is meant.
    const giving = only(covering.filter((part) => gives(part, name.day)))
    const day = giving && numberOfDay(name.day) + giving.repeat.shift
    return {
      event: (giving ?? only(covering))?.event ?? null,
      date: giving && day !== undefined ? dateOn(giving, day) : null,
      dayOnScreen: day === undefined ? null : dayOfNumber(day),
      isReplaced: replaced.has(keyOf(name)),
    }
  }
}

/**
 * The changed dates of a part of a series whose rule this version cannot read, by id. The
 * series can still give them on another device: do not call one an ordinary event, and
 * change nothing of it but its tasks and its exam mark.
 */
export const unsureDates = <E extends DatedEvent>(
  content: DatedContent<E>,
  clock: ZoneClock,
): ReadonlySet<string> => new Set(openContent(content, clock).unsure.keys())

/**
 * The date that a link names, by the id of its event and its day. An event that shows once
 * is found whatever the day says: a link made before it left its series still opens it. A
 * date that the student changed since, or that is after a cut, is found where it is now.
 * Without a day, a series answers with its first date that still shows, a changed one
 * included. When two events replaced the same date, it is the first in the order of
 * `datesBetween`. Nothing when that date is not shown any more.
 */
export function findDate<E extends DatedEvent>(
  content: DatedContent<E>,
  { event, day }: { event: string; day?: Day | null | undefined },
  clock: ZoneClock,
): ShownDate<E> | undefined {
  const { series, alone } = openContent(content, clock)
  const itself = alone.find((date) => date.event.id === event)
  if (itself) return itself
  const named = series.find((one) => one.event.id === event)
  if (day === undefined || day === null) return named && firstOf(named)
  if (!isDay(day)) return undefined
  const dates = datesNamed(familyWith(series, event), day).sort(byStart)
  // Two series can both show a day: the one that the link names comes first.
  return dates.find((date) => date.event.id === event) ?? dates[0]
}

/** Every part of the series that an event is in, also once that part is gone. */
function familyWith<E extends DatedEvent>(
  series: readonly Series<E>[],
  event: string,
): Series<E>[] {
  const named = series.find((one) => one.event.id === event)
  return series.filter(({ family }) => family === (named?.family ?? event))
}

/**
 * The date of this name in the parts of a series: the event of its own that holds it, or
 * what the rule gives. More than one when two devices edited it without knowing.
 */
function datesNamed<E extends DatedEvent>(
  parts: readonly Series<E>[],
  day: Day,
): ShownDate<E>[] {
  const changed = parts.flatMap((one) =>
    one.changed.filter((date) => date.day === day),
  )
  if (changed.length > 0) return changed
  return parts.flatMap((one) => {
    const number = numberOfDay(day) + one.repeat.shift
    return [...datesOf(one, number, number)]
  })
}

/**
 * Where the date of this name shows, on whatever day: in each event of its own that holds
 * it, also when no rule gives it any more, or in the series. More than one when two devices
 * changed the same date, or cut its series there, without knowing of each other.
 */
export function datesOfName<E extends DatedEvent>(
  { series, alone }: OpenContent<E>,
  { event: family, day }: DateOf,
): ShownDate<E>[] {
  const own = alone.filter(({ event: { repeat, partOf } }) => {
    const name = repeat ? null : readDateOf(partOf)
    return name?.event === family && name.day === day
  })
  if (own.length > 0) return own
  return series
    .filter((one) => one.family === family)
    .flatMap((one) => {
      const number = numberOfDay(day) + one.repeat.shift
      return [...datesOf(one, number, number)]
    })
}

/**
 * Whether a family shows a date on the day of the student that has this instant: one of a
 * series, one that the student changed, or what is left alone of it.
 */
export function isFamilyOnDay<E extends DatedEvent>(
  { series, alone }: OpenContent<E>,
  family: string,
  instant: Date,
  isSameDay: (a: Date, b: Date) => boolean,
): boolean {
  const isOnIt = ({ startsAt }: ShownDate<E>) => isSameDay(startsAt, instant)
  if (alone.some((date) => familyOf(date.event) === family && isOnIt(date)))
    return true
  return series.some((one) => {
    if (one.family !== family) return false
    // The day of the student is on two or three days in the zone of the rule. On a day of
    // 25 hours, the last one is two days after the first.
    const number = Math.floor(one.clock.shownAt(instant.getTime()) / DAY_MS)
    return [...datesOf(one, number - 2, number + 2)].some(isOnIt)
  })
}

/** The events that show the date of this name. */
export const eventsOfDate = <E extends DatedEvent>(
  content: DatedContent<E>,
  name: DateOf,
  clock: ZoneClock,
): E[] =>
  datesOfName(openContent(content, clock), name).map(({ event }) => event)

/** Its first date that still shows, which is where the tasks of the series are. */
export function firstOf<E extends DatedEvent>(
  series: Series<E>,
): ShownDate<E> | undefined {
  const [first] = datesOf(
    series,
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  )
  return [...series.changed, ...(first ? [first] : [])].sort(byStart)[0]
}

function nextOf<E extends DatedEvent>(
  series: Series<E>,
  changed: readonly ShownDate<E>[],
  now: Date,
  isPast: (date: ShownDate<E>, instant: Date) => boolean,
): ShownDate<E> | undefined {
  const next = changed.filter((date) => !isPast(date, now))
  const days = datesOf(
    series,
    firstDayAt(series, now),
    Number.POSITIVE_INFINITY,
  )
  for (const date of days)
    if (!isPast(date, now)) {
      next.push(date)
      break
    }
  return next.sort(byStart)[0]
}

function lastOf<E extends DatedEvent>(
  series: Series<E>,
  changed: readonly ShownDate<E>[],
): ShownDate<E> | undefined {
  const [last] = datesOf(
    series,
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    "backwards",
  )
  return [...changed, ...(last ? [last] : [])].sort(byStart).at(-1)
}
