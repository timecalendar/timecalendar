import {
  datesBetween,
  type DatedContent,
  type DatedEvent,
  type DateMark,
  findDate,
  firstDate,
  intlClock,
  nextDate,
  type ShownDate,
} from "@timecalendar/client-core/events"
import { taskCountOf } from "@timecalendar/client-core/tasks"
import type { PersonalEventRow } from "../store/workspaceRows"
import type { WorkspaceEvent } from "../types"
import {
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
import type { WorkspaceTasks } from "./tasks"

// The dates of the timetable. An event of the student is stored once, and one that
// repeats shows on many days: a screen asks for the dates of a range (`datesInRange`),
// for each event once (`nextDates`), or for what is stored (`once` and `series`). The
// dates come from `client-core`, and nothing on the website computes one.
//
// No event repeats yet: `repeat`, `partOf` and the marks have no place in the browser.
// Once they have one, `StoredRow` and `storedEvents` read them here, and nowhere else.
// An account can already send the first two: a series without its marks would show the
// dates that the student removed, so each event shows once until then.

type StoredRow = PersonalEventRow & Pick<DatedEvent, "repeat" | "partOf">

/** The student's own events, as the browser holds them. */
export type StoredEvents = {
  rows: readonly StoredRow[]
  marks: readonly DateMark[]
}

const NO_MARKS: readonly DateMark[] = []

export const storedEvents = (
  rows: readonly PersonalEventRow[],
): StoredEvents => ({
  rows: rows.map((row) => ({ ...row, repeat: null, partOf: null })),
  marks: NO_MARKS,
})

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
  a.start.localeCompare(b.start) || a.end.localeCompare(b.end)

export const inOrder = (...lists: (readonly WorkspaceEvent[])[]) =>
  lists.flat().sort(byStart)

/** The one place that reads whether an event repeats. */
export function splitEvents(
  { rows, marks }: StoredEvents,
  groupName: string,
): Pick<TimetableEvents, "once" | "series"> {
  const once: WorkspaceEvent[] = []
  const events: SeriesEvent[] = []
  for (const row of rows) {
    const event = toPersonalWorkspaceEvent(row, groupName)
    const { id, time, repeat, partOf } = row
    if (!repeat && !partOf) once.push(event)
    else
      events.push({
        id,
        time: { startsAt: new Date(time.start), endsAt: new Date(time.end) },
        repeat,
        partOf,
        event,
      })
  }
  return { once, series: { events, marks } }
}

/** An event at the hours of a date, which can be the one of an event that replaced it. */
function atDate({
  event: { id, event },
  day,
  startsAt,
  endsAt,
}: ShownDate<SeriesEvent>): WorkspaceEvent {
  const times = { start: startsAt.toISOString(), end: endsAt.toISOString() }
  return day === null
    ? { ...event, ...times }
    : { ...event, ...times, day, key: keyOfDate({ id, day }) }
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

/** Every date that touches a range, by start. */
export function datesInRange(
  events: TimetableEvents,
  range: DateRange,
): readonly WorkspaceEvent[] {
  const { once, series } = events
  const shown = once.filter((event) => isInRange(event, range))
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

/** In a list of titles, whether a changed date has a line of its own. */
export const hasOtherTexts = (a: WorkspaceEvent, b: WorkspaceEvent) =>
  a.title !== b.title ||
  (a.location ?? "") !== (b.location ?? "") ||
  (a.description ?? "") !== (b.description ?? "")

/** The same, in the list of the exams. */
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
