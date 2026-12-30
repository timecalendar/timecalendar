import { type Day, DAY_MS, dayOfNumber, isDay, numberOfDay } from "./days"
import {
  type DateOf,
  daysOfRule,
  lastDayOf,
  readRepeat,
  type Repeat,
} from "./repeat"
import {
  intlClock,
  openWallClock,
  type WallClock,
  type ZoneClock,
} from "./zones"

// Who shows which date. A series is one event with a rule. A date that the student
// changed is an event of its own, and one that they removed is a mark. A series cut in
// two is two series. All of them name the first series, and they are a family with it.

/** A personal event as it is stored. */
export type DatedEvent = {
  id: string
  time: { startsAt: Date; endsAt: Date }
  /** Any object: a newer version may write a rule that this one does not know. */
  repeat?: object | null | undefined
  /** With a rule: this series starts from that date. Without: it replaces that date. */
  partOf?: object | null | undefined
}

export type DateMark = { date: DateOf; hidden: boolean }

/**
 * Give every event that has a `repeat` or a `partOf`, and every mark, whatever the dates
 * asked: a practice moved from October to December still hides the one of October.
 */
export type DatedContent<E extends DatedEvent> = {
  events: readonly E[]
  marks: readonly DateMark[]
}

export type ShownDate<E extends DatedEvent> = {
  /** The event to read: the series, or the event that replaces this date. */
  event: E
  /**
   * The day in the name of the date (`DateOf`), which is not the day on screen once the
   * series was moved. Null for an event that is not a date of a series.
   */
  day: Day | null
  startsAt: Date
  endsAt: Date
}

export type Series<E extends DatedEvent> = {
  event: E
  repeat: Repeat
  /** The first series of its family. */
  family: string
  /** The name of the first date of each part of its family, in order. */
  starts: readonly Day[]
  /** The days it covers in its family, on screen and not in names. */
  first: number
  last: number
  /** The names that a mark or a changed date hides. */
  hidden: ReadonlySet<Day>
  /** Its dates that are events of their own. */
  changed: ShownDate<E>[]
  /** Those of its whole family, also when no rule gives their name today. */
  changes: readonly { event: E; day: Day }[]
  /** The clock of the rule. Both hours count from the midnight before the start. */
  clock: WallClock
  start: number
  end: number
  length: number
}

type Part<E> = { event: E; repeat: Repeat; clock: WallClock; from: Day }

type Family<E> = {
  id: string
  parts: Part<E>[]
  /** The name of the first date of each part, in order, also when its rule is unknown. */
  starts: Day[]
  /** Those that this version cannot read. Null for a first series, which has no name. */
  unread: Set<Day | null>
  hidden: Set<Day>
  changes: { event: E; day: Day }[]
}

export function readDateOf(value: object | null | undefined): DateOf | null {
  const { event, day } = (value ?? {}) as Partial<DateOf>
  return typeof event === "string" && isDay(day) ? { event, day } : null
}

/** The id of the first series of its family, which every member names. */
export const familyOf = (event: DatedEvent) =>
  readDateOf(event.partOf)?.event ?? event.id

const lengthOf = ({ time }: DatedEvent) =>
  time.endsAt.getTime() - time.startsAt.getTime()

/** An event at its own time. */
const itself = <E extends DatedEvent>(
  event: E,
  day: Day | null,
): ShownDate<E> => ({
  event,
  day,
  startsAt: event.time.startsAt,
  endsAt: event.time.endsAt,
})

/**
 * A part shows from its own first name until the one before the next part. Two that
 * start on the same day both show, so that nothing the student typed is out of sight.
 */
function openSeries<E extends DatedEvent>(
  { event, repeat, clock, from }: Part<E>,
  { id, starts, hidden, changes }: Family<E>,
): Series<E> {
  const next = starts.find((day) => day > from)
  const shown = clock.shownAt(event.time.startsAt.getTime())
  const midnight = Math.floor(shown / DAY_MS) * DAY_MS
  const start = shown - midnight
  const end = clock.shownAt(event.time.endsAt.getTime()) - midnight
  return {
    event,
    repeat,
    family: id,
    starts,
    first: numberOfDay(from) + repeat.shift,
    last: next
      ? numberOfDay(next) + repeat.shift - 1
      : Number.POSITIVE_INFINITY,
    hidden,
    changed: [],
    changes,
    clock,
    start,
    end,
    // The clock can go back during the event: from the first 02:45 to the second 02:15.
    length: end > start ? end - start : lengthOf(event),
  }
}

/** Whether a name is in the days of a series, which may give no date there. */
export function covers<E extends DatedEvent>(
  { repeat, first, last }: Series<E>,
  name: Day,
): boolean {
  const day = numberOfDay(name) + repeat.shift
  return day >= first && day <= Math.min(last, lastDayOf(repeat))
}

/** Whether a series has a date of this name, hidden or not. */
export function gives<E extends DatedEvent>(
  series: Series<E>,
  name: Day,
): boolean {
  const day = numberOfDay(name) + series.repeat.shift
  return (
    covers(series, name) &&
    daysOfRule(series.repeat, day, day).next().done === false
  )
}

export const nameOf = ({ shift }: Repeat, day: number): Day =>
  dayOfNumber(day - shift)

/** The name of the first date of a rule, also when that date is hidden. */
export const firstNameOf = (repeat: Repeat): Day =>
  nameOf(repeat, numberOfDay(repeat.from))

const isCoveredByUnread = <E>({ starts, unread }: Family<E>, name: Day) =>
  unread.has(starts.filter((day) => day <= name).at(-1) ?? null)

export type OpenContent<E extends DatedEvent> = {
  series: Series<E>[]
  alone: ShownDate<E>[]
  /** The names of the changed dates that a part still gives or not: nobody can say here. */
  unsure: Map<string, DateOf>
  /** Those that two parts give: nothing says which one it is of, so it is of neither. */
  shared: Map<string, DateOf>
  /** Whether the part that covers this name is one that this version cannot read. */
  isUnread: (name: DateOf) => boolean
}

type CachedOpenContent = {
  events: readonly DatedEvent[]
  eventsLength: number
  firstEvent: DatedEvent | undefined
  lastEvent: DatedEvent | undefined
  marks: readonly DateMark[]
  marksLength: number
  firstMark: DateMark | undefined
  lastMark: DateMark | undefined
  result: OpenContent<DatedEvent>
}

const openedCache = new WeakMap<object, CachedOpenContent>()

/** Every series, and `alone` the events that show once, at their own time. */
export function openContent<E extends DatedEvent>(
  content: DatedContent<E>,
  zoneClock: ZoneClock,
): OpenContent<E> {
  const { events, marks } = content
  if (zoneClock === intlClock) {
    const cached = openedCache.get(content)
    if (
      cached !== undefined &&
      cached.events === events &&
      cached.eventsLength === events.length &&
      cached.firstEvent === events[0] &&
      cached.lastEvent === events[events.length - 1] &&
      cached.marks === marks &&
      cached.marksLength === marks.length &&
      cached.firstMark === marks[0] &&
      cached.lastMark === marks[marks.length - 1]
    )
      return cached.result as OpenContent<E>
  }
  const clocks = new Map<string, WallClock | null>()
  const clockOf = (zone: string) => {
    let clock = clocks.get(zone)
    if (clock === undefined) {
      clock = openWallClock(zone, zoneClock)
      clocks.set(zone, clock)
    }
    return clock
  }
  const families = new Map<string, Family<E>>()
  const openFamily = (id: string) => {
    let family = families.get(id)
    if (!family) {
      family = {
        id,
        parts: [],
        starts: [],
        unread: new Set(),
        hidden: new Set(),
        changes: [],
      }
      families.set(id, family)
    }
    return family
  }
  const alone: ShownDate<E>[] = []

  for (const event of events) {
    const partOf = readDateOf(event.partOf)
    // It has no hour to show, and still holds its place in its family.
    const isDamaged = Number.isNaN(lengthOf(event))
    if (event.repeat) {
      const repeat = isDamaged ? null : readRepeat(event.repeat, clockOf)
      const clock = repeat && clockOf(repeat.zone)
      const from = partOf?.day ?? (repeat && firstNameOf(repeat))
      const family = openFamily(partOf?.event ?? event.id)
      if (from) family.starts.push(from)
      if (repeat && clock && from)
        family.parts.push({ event, repeat, clock, from })
      else {
        family.unread.add(from)
        if (!isDamaged) alone.push(itself(event, null))
      }
    } else if (partOf) {
      const family = openFamily(partOf.event)
      family.hidden.add(partOf.day)
      if (!isDamaged) family.changes.push({ event, day: partOf.day })
    } else if (!isDamaged) alone.push(itself(event, null))
  }
  for (const { date, hidden } of marks)
    if (hidden) families.get(date.event)?.hidden.add(date.day)

  const series: Series<E>[] = []
  const unsure: OpenContent<E>["unsure"] = new Map()
  const shared: OpenContent<E>["shared"] = new Map()
  for (const family of families.values()) {
    family.starts.sort()
    const own = family.parts.map((part) => openSeries(part, family))
    for (const { event, day } of family.changes) {
      const [owner, other] = own.filter((one) => gives(one, day))
      const name = { event: family.id, day }
      // An ordinary event once no rule gives its name, or when two do.
      const date = itself(event, owner && !other ? day : null)
      if (other) shared.set(event.id, name)
      else if (owner) owner.changed.push(date)
      else if (isCoveredByUnread(family, day)) unsure.set(event.id, name)
      alone.push(date)
    }
    series.push(...own)
  }
  const isUnread = ({ event, day }: DateOf) => {
    const family = families.get(event)
    return family !== undefined && isCoveredByUnread(family, day)
  }
  const result: OpenContent<E> = { series, alone, unsure, shared, isUnread }
  if (zoneClock === intlClock) {
    openedCache.set(content, {
      events,
      eventsLength: events.length,
      firstEvent: events[0],
      lastEvent: events[events.length - 1],
      marks,
      marksLength: marks.length,
      firstMark: marks[0],
      lastMark: marks[marks.length - 1],
      result,
    })
  }
  return result
}
