import {
  datesBetween,
  type DatedContent,
  type DatedEvent,
  familyOf,
  findAgain,
  findDate,
  findShown,
  firstDate,
  intlClock,
  nextDate,
  readDateOf,
  type SeenDate,
  type ShownDate,
  stateOfSeen,
} from "@timecalendar/client-core/events"
import { taskCountOf } from "@timecalendar/client-core/tasks"
import type { DateMarkRow, PersonalEventRow } from "../store/workspaceRows"
import type { WorkspaceEvent } from "../types"
import {
  browserClock,
  type DateRange,
  eventInterval,
  findWeekWithEvents,
  weekRange,
} from "./dateHelpers"
import {
  type EventDate,
  keyOfDate,
  toPersonalWorkspaceEvent,
} from "./personalEvents"
import { repeatsOf, toDatedEvent } from "./repeats"
import type { WorkspaceTasks } from "./tasks"

// The dates of the timetable. An event of the student is stored once, and one that
// repeats shows on many days: a screen asks for the dates of a range (`datesInRange`),
// for each event once (`nextDates`), or for what is stored (`once` and `series`). The
// dates come from `client-core`, and nothing on the website computes one.

/** The student's own events, as the browser holds them. */
export type StoredEvents = {
  rows: readonly PersonalEventRow[]
  marks: readonly Omit<DateMarkRow, "id">[]
}

type SeriesEvent = DatedEvent & { event: WorkspaceEvent }

/** What the timetable can show, whatever the days on screen. */
export type TimetableEvents = {
  /** The classes and the events that do not repeat, by start. */
  once: readonly WorkspaceEvent[]
  /** The events that repeat, with their changed dates and their marks. */
  series: DatedContent<SeriesEvent>
  tasksOf: WorkspaceTasks["tasksOf"]
}

const byStart = (a: WorkspaceEvent, b: WorkspaceEvent) =>
  a.start < b.start
    ? -1
    : a.start > b.start
      ? 1
      : a.end < b.end
        ? -1
        : a.end > b.end
          ? 1
          : 0

const isSortedByStart = (list: readonly WorkspaceEvent[]) => {
  for (let i = 1; i < list.length; i += 1) {
    if (byStart(list[i - 1]!, list[i]!) > 0) return false
  }
  return true
}

const mergeTwoSorted = (
  a: readonly WorkspaceEvent[],
  b: readonly WorkspaceEvent[],
): WorkspaceEvent[] => {
  const merged: WorkspaceEvent[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (byStart(a[i]!, b[j]!) <= 0) merged.push(a[i++]!)
    else merged.push(b[j++]!)
  }
  while (i < a.length) merged.push(a[i++]!)
  while (j < b.length) merged.push(b[j++]!)
  return merged
}

export const inOrder = (...lists: (readonly WorkspaceEvent[])[]) => {
  if (lists.length === 2) {
    const [first, second] = lists as [
      readonly WorkspaceEvent[],
      readonly WorkspaceEvent[],
    ]
    if (second.length === 0)
      return isSortedByStart(first) ? [...first] : [...first].sort(byStart)
    if (first.length === 0)
      return isSortedByStart(second) ? [...second] : [...second].sort(byStart)
    if (isSortedByStart(first)) {
      const sortedSecond = isSortedByStart(second)
        ? second
        : [...second].sort(byStart)
      return mergeTwoSorted(first, sortedSecond)
    }
  }
  return lists.flat().sort(byStart)
}

/** The one place that reads whether an event repeats. */
export function splitEvents(
  { rows, marks }: StoredEvents,
  groupName: string,
): Pick<TimetableEvents, "once" | "series"> {
  const once: WorkspaceEvent[] = []
  const events: SeriesEvent[] = []
  const repeats = repeatsOf(rows)
  for (const row of rows) {
    const event = toPersonalWorkspaceEvent(row, groupName)
    if (!row.repeat && !row.partOf) {
      once.push(event)
      continue
    }
    const repeat = repeats.get(row.id)
    events.push({
      ...toDatedEvent(row),
      event: repeat ? { ...event, repeat } : event,
    })
  }
  return { once, series: { events, marks } }
}

/** An event at the hours of a date, which can be the one of an event that replaced it. */
function atDate({
  event: stored,
  day,
  startsAt,
  endsAt,
}: ShownDate<SeriesEvent>): WorkspaceEvent {
  const { id, event } = stored
  const times = { start: startsAt.toISOString(), end: endsAt.toISOString() }
  if (day !== null) {
    const dateOf = { event: familyOf(stored), day }
    return { ...event, ...times, day, dateOf, key: keyOfDate({ id, day }) }
  }
  // No series gives it any more, and it still has the name of its date.
  const dateOf = stored.repeat ? null : readDateOf(stored.partOf)
  return { ...event, ...times, ...(dateOf && { dateOf }) }
}

const withTasks =
  ({ tasksOf }: TimetableEvents) =>
  (date: ShownDate<SeriesEvent>): WorkspaceEvent => {
    const event = atDate(date)
    const taskCount = taskCountOf(tasksOf(event))
    return taskCount ? { ...event, taskCount } : event
  }

/** An event without a length is in the range that holds its start, like in `client-core`. */
const isInRange = (event: WorkspaceEvent, range: DateRange) => {
  const { start, end } = eventInterval(event)
  return start < range.end && (end > range.start || start >= range.start)
}

const SHORT_EVENT_MAX_MS = 24 * 60 * 60 * 1000
const INDEX_THRESHOLD = 32

type OnceIndex = {
  shortIndices: number[]
  shortStarts: number[]
  shortEnds: number[]
  maxShortDurationMs: number
  extra: { index: number; startMs: number; endMs: number }[]
}

const onceIndexCache = new WeakMap<readonly WorkspaceEvent[], OnceIndex>()

function getOnceIndex(once: readonly WorkspaceEvent[]): OnceIndex {
  const cached = onceIndexCache.get(once)
  if (cached) return cached
  const shortIndices: number[] = []
  const shortStarts: number[] = []
  const shortEnds: number[] = []
  const extra: { index: number; startMs: number; endMs: number }[] = []
  let maxShortDurationMs = 0
  let lastShortStart = -Infinity

  for (let i = 0; i < once.length; i += 1) {
    const event = once[i]!
    if (event.allDay) {
      const interval = eventInterval(event)
      extra.push({
        index: i,
        startMs: interval.start.getTime(),
        endMs: interval.end.getTime(),
      })
      continue
    }
    const startMs = Date.parse(event.start)
    const endMs = Date.parse(event.end)
    const duration = endMs - startMs
    if (
      startMs >= lastShortStart &&
      duration >= 0 &&
      duration <= SHORT_EVENT_MAX_MS
    ) {
      shortIndices.push(i)
      shortStarts.push(startMs)
      shortEnds.push(endMs)
      if (duration > maxShortDurationMs) maxShortDurationMs = duration
      lastShortStart = startMs
    } else {
      extra.push({ index: i, startMs, endMs })
    }
  }

  const index: OnceIndex = {
    shortIndices,
    shortStarts,
    shortEnds,
    maxShortDurationMs,
    extra,
  }
  onceIndexCache.set(once, index)
  return index
}

const lowerBound = (arr: readonly number[], target: number): number => {
  let lo = 0
  let hi = arr.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid]! < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

function filterOnceInRange(
  once: readonly WorkspaceEvent[],
  range: DateRange,
): WorkspaceEvent[] {
  if (once.length <= INDEX_THRESHOLD) {
    return once.filter((event) => isInRange(event, range))
  }
  const { shortIndices, shortStarts, shortEnds, maxShortDurationMs, extra } =
    getOnceIndex(once)
  const rangeStart = range.start.getTime()
  const rangeEnd = range.end.getTime()

  const lo = lowerBound(shortStarts, rangeStart - maxShortDurationMs)
  const hi = lowerBound(shortStarts, rangeEnd)

  if (extra.length === 0) {
    const shown: WorkspaceEvent[] = []
    for (let i = lo; i < hi; i += 1) {
      if (shortEnds[i]! > rangeStart || shortStarts[i]! >= rangeStart) {
        shown.push(once[shortIndices[i]!]!)
      }
    }
    return shown
  }

  const matchedIndices: number[] = []
  for (let i = lo; i < hi; i += 1) {
    if (shortEnds[i]! > rangeStart || shortStarts[i]! >= rangeStart) {
      matchedIndices.push(shortIndices[i]!)
    }
  }
  let addedExtra = false
  for (let i = 0; i < extra.length; i += 1) {
    const item = extra[i]!
    if (
      item.startMs < rangeEnd &&
      (item.endMs > rangeStart || item.startMs >= rangeStart)
    ) {
      matchedIndices.push(item.index)
      addedExtra = true
    }
  }
  if (addedExtra) matchedIndices.sort((a, b) => a - b)
  return matchedIndices.map((idx) => once[idx]!)
}

/** Every date that touches a range, by start. */
export function datesInRange(
  events: TimetableEvents,
  range: DateRange,
): readonly WorkspaceEvent[] {
  const { once, series } = events
  const shown = filterOnceInRange(once, range)
  if (series.events.length === 0) return shown
  const days = { from: range.start, to: range.end }
  const dates = datesBetween(series, days, intlClock)
  return inOrder(shown, dates.map(withTasks(events)))
}

/**
 * Each class and each event once, by start: an event that repeats is at its next date, the
 * one going on included, or at its last one when it ended. It is not there when no date is
 * left to it. A changed date counts for its series, unless `hasOwnLine` says that the list
 * shows it apart. `toCome` leaves out the date going on when there is another one.
 */
export function nextDates(
  events: TimetableEvents,
  now: Date,
  {
    hasOwnLine = () => false,
    toCome,
  }: {
    hasOwnLine?: (changed: WorkspaceEvent, series: WorkspaceEvent) => boolean
    toCome?: boolean
  } = {},
): readonly WorkspaceEvent[] {
  const { once, series } = events
  if (series.events.length === 0) return once
  const inTheirSeries = new Set<string>()
  const counts = (changed: SeriesEvent, own: SeriesEvent) => {
    if (hasOwnLine(changed.event, own.event)) return false
    inTheirSeries.add(changed.id)
    return true
  }
  const found = nextDate(series, now, intlClock, counts, { toCome })
  // One changed date can be the next one of two series: it is one line.
  const dates = new Set<ShownDate<SeriesEvent>>()
  for (const [id, date] of found) if (!inTheirSeries.has(id)) dates.add(date)
  return inOrder(once, [...dates].map(withTasks(events)))
}

/** In the list of the exams, whether a changed date has a line of its own. */
export const isExamApart = (a: WorkspaceEvent, b: WorkspaceEvent) =>
  (a.type === "exam") !== (b.type === "exam")

/**
 * The event that is opened, at its date of now. One that does not repeat is found whatever
 * the day, and a series without a day answers with its first date. Nothing when that date
 * shows no more.
 */
export function eventAtDate(
  events: TimetableEvents,
  { id, day }: EventDate,
): WorkspaceEvent | undefined {
  const key = keyOfDate({ id })
  const own = events.once.find((event) => event.key === key)
  if (own) return own
  const date = findDate(events.series, { event: id, day }, intlClock)
  return date && withTasks(events)(date)
}

/** An event that does not repeat, for the search of a date. */
const datedOnce = (id: string, event: WorkspaceEvent): SeriesEvent => ({
  id,
  time: { startsAt: new Date(event.start), endsAt: new Date(event.end) },
  event,
})

/** Where the event of this date can be found, also when it shows once. */
const contentFor = (
  { once, series }: TimetableEvents,
  { event: id }: SeenDate,
): TimetableEvents["series"] => {
  const key = keyOfDate({ id })
  const event = once.find((own) => own.key === key)
  if (!event) return series
  return { ...series, events: [...series.events, datedOnce(id, event)] }
}

/**
 * The date that was open, where it is now. Another date never takes its place. `isAway`: it
 * was missing just before, or an edit of this page just named it.
 */
export function dateStillShown(
  events: TimetableEvents,
  seen: SeenDate,
  isAway = false,
): WorkspaceEvent | undefined {
  const find = isAway ? findAgain : findShown
  const date = find(contentFor(events, seen), seen, browserClock)
  if (!date) return undefined
  const { event, repeat, partOf } = date.event
  return repeat || partOf ? withTasks(events)(date) : event
}

/** Whether something of a date that is not found still shows, for the words. */
export const isStillThere = (events: TimetableEvents, seen: SeenDate) =>
  stateOfSeen(contentFor(events, seen), seen, browserClock).is !== "gone"

/**
 * Where the tasks of each event of a series are, by its id: on its first date that still
 * shows, a changed one included. Without a date left, the event is hidden, at its own time.
 */
export function firstDates(
  series: TimetableEvents["series"],
): ReadonlyMap<string, WorkspaceEvent> {
  if (series.events.length === 0) return new Map()
  const found = firstDate(series, intlClock)
  return new Map(
    series.events.map(({ id, event }) => {
      const date = found.get(id)
      return [id, date ? atDate(date) : { ...event, isHidden: true }]
    }),
  )
}

/**
 * The Monday of the closest week that has an event, to leave an empty day or week. Null
 * when this one has events, or when there is no other.
 */
export function findOtherWeek(
  events: TimetableEvents,
  anchor: Date,
): Date | null {
  const week = weekRange(anchor)
  const around = [...datesInRange(events, week), ...nextDates(events, week.end)]
  const target = findWeekWithEvents(around, anchor)
  return target?.getTime() === week.start.getTime() ? null : target
}
