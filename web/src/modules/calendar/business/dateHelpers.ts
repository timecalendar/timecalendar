import {
  type FormClock,
  intlClock,
  type StudentClock,
} from "@timecalendar/client-core/events"
import {
  addDays,
  differenceInMinutes,
  format,
  isSameDay,
  startOfDay,
  startOfWeek,
} from "date-fns"
import { fr } from "date-fns/locale"
import type { CalendarEventData, CalendarViewMode } from "../types"

// Date arithmetic of the workspace, in the browser's local time zone. Weeks
// start on Monday (French convention); ranges are half-open [start, end).

export const WEEK_OPTIONS = { weekStartsOn: 1 } as const

export const DEFAULT_SLOT_MIN_MINUTES = 7 * 60 + 30
export const DEFAULT_SLOT_MAX_MINUTES = 20 * 60 + 30

export type DateRange = { start: Date; end: Date }

export const startOfCalendarWeek = (date: Date) =>
  startOfWeek(date, WEEK_OPTIONS)

/** The local calendar date (`yyyy-MM-dd`) an all-day instant stands for. */
export function allDayDateKey(iso: string): string {
  // All-day events are exported as UTC midnights: their UTC date is the day,
  // whatever the browser's offset. Anything else is read in local time.
  const utcMidnight = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/.exec(iso)
  if (utcMidnight?.[1]) return utcMidnight[1]
  return format(new Date(iso), "yyyy-MM-dd")
}

const localDate = (key: string) => {
  const [year, month, day] = key.split("-").map(Number)
  return new Date(year!, month! - 1, day)
}

/** The event's local interval; an all-day event covers whole local days. */
export function eventInterval(
  event: Pick<CalendarEventData, "start" | "end" | "allDay">,
): DateRange {
  if (event.allDay) {
    const start = localDate(allDayDateKey(event.start))
    const end = localDate(allDayDateKey(event.end))
    return { start, end: end > start ? end : addDays(start, 1) }
  }
  return { start: new Date(event.start), end: new Date(event.end) }
}

export const overlaps = (a: DateRange, b: DateRange) =>
  a.start < b.end && a.end > b.start

export function eventsInRange<T extends CalendarEventData>(
  events: readonly T[],
  range: DateRange,
): T[] {
  return events.filter((event) => overlaps(eventInterval(event), range))
}

/** The week (Monday 00:00 to the next Monday) holding `anchor`. */
export const weekRange = (anchor: Date): DateRange => {
  const start = startOfCalendarWeek(anchor)
  return { start, end: addDays(start, 7) }
}

/** The dates a view covers around `anchor`. */
export function viewRange(view: CalendarViewMode, anchor: Date): DateRange {
  if (view === "day") {
    const start = startOfDay(anchor)
    return { start, end: addDays(start, 1) }
  }
  return weekRange(anchor)
}

/**
 * The weekdays a 5-day week hides (FullCalendar `hiddenDays`, 0 = Sunday):
 * the weekend, unless an event touches Saturday (then only Sunday stays
 * hidden) or Sunday (then the whole week shows).
 */
export function computeWorkWeekHiddenDays(
  events: readonly CalendarEventData[],
  anchor: Date,
): number[] {
  const { start } = weekRange(anchor)
  const saturday = { start: addDays(start, 5), end: addDays(start, 6) }
  const sunday = { start: addDays(start, 6), end: addDays(start, 7) }
  let showSaturday = false
  for (const event of events) {
    const interval = eventInterval(event)
    if (overlaps(interval, sunday)) return []
    if (overlaps(interval, saturday)) showSaturday = true
  }
  return showSaturday ? [0] : [0, 6]
}

const toDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}:00`
}

/**
 * What the clock shows, in minutes. The grid places events by it, and on two days
 * of the year it is not the time since midnight.
 */
const clockMinutes = (date: Date) => date.getHours() * 60 + date.getMinutes()

export type SlotWindow = { slotMinTime: string; slotMaxTime: string }

/**
 * The visible hours of the timed grid: 07:30–20:30, widened to the nearest
 * half hour around any timed event of the range (never past 00:00–24:00).
 */
export function computeSlotWindow(
  events: readonly CalendarEventData[],
  range: DateRange,
): SlotWindow {
  let min = DEFAULT_SLOT_MIN_MINUTES
  let max = DEFAULT_SLOT_MAX_MINUTES
  for (
    let day = startOfDay(range.start);
    day < range.end;
    day = addDays(day, 1)
  ) {
    const dayRange = { start: day, end: addDays(day, 1) }
    for (const event of events) {
      if (event.allDay) continue
      const interval = eventInterval(event)
      if (!overlaps(interval, dayRange)) continue
      min = Math.min(
        min,
        interval.start > dayRange.start ? clockMinutes(interval.start) : 0,
      )
      max = Math.max(
        max,
        interval.end < dayRange.end ? clockMinutes(interval.end) : 24 * 60,
      )
    }
  }
  min = Math.max(0, Math.floor(min / 30) * 30)
  max = Math.min(24 * 60, Math.ceil(max / 30) * 30)
  return { slotMinTime: toDuration(min), slotMaxTime: toDuration(max) }
}

/**
 * The Monday of the week to jump to from an empty week: the next week with an
 * event, else the latest earlier one, else null.
 */
export function findWeekWithEvents(
  events: readonly CalendarEventData[],
  anchor: Date,
): Date | null {
  const { start, end } = weekRange(anchor)
  let next: Date | null = null
  let previous: Date | null = null
  for (const event of events) {
    const interval = eventInterval(event)
    if (interval.start >= end) {
      if (!next || interval.start < next) next = interval.start
    } else if (interval.end <= start) {
      if (!previous || interval.start > previous) previous = interval.start
    } else {
      return start
    }
  }
  const target = next ?? previous
  return target ? startOfCalendarWeek(target) : null
}

/** `yyyy-MM-dd` keys of the days in [start, start + days) touched by an event. */
export function busyDayKeys(
  events: readonly CalendarEventData[],
  start: Date,
  days: number,
): Set<string> {
  const end = addDays(start, days)
  const keys = new Set<string>()
  for (const event of events) {
    const interval = eventInterval(event)
    if (interval.end <= start || interval.start >= end) continue
    for (
      let day = startOfDay(interval.start < start ? start : interval.start);
      day < interval.end && day < end;
      day = addDays(day, 1)
    )
      keys.add(formatDayKey(day))
  }
  return keys
}

/** The anchor one period before (-1) or after (+1). */
export const shiftAnchor = (
  view: CalendarViewMode,
  anchor: Date,
  direction: -1 | 1,
) => addDays(anchor, view === "day" ? direction : 7 * direction)

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1)

const fmt = (date: Date, pattern: string) =>
  format(date, pattern, { locale: fr })

/** "7 – 11 déc. 2026", "30 nov. – 6 déc. 2026", "28 déc. – 1 janv. 2027". */
export function formatDateRange(first: Date, last: Date): string {
  if (isSameDay(first, last)) return fmt(first, "d MMM yyyy")
  if (first.getMonth() !== last.getMonth())
    return `${fmt(first, "d MMM")} – ${fmt(last, "d MMM yyyy")}`
  return `${fmt(first, "d")} – ${fmt(last, "d MMM yyyy")}`
}

/** The toolbar title of a view: a day, or the visible days of the week. */
export function formatViewTitle(
  view: CalendarViewMode,
  anchor: Date,
  hiddenDays: readonly number[] = [],
): string {
  if (view === "day") return capitalize(fmt(anchor, "EEEE d MMMM yyyy"))
  const { start } = weekRange(anchor)
  let lastOffset = 6
  while (
    lastOffset > 0 &&
    hiddenDays.includes(addDays(start, lastOffset).getDay())
  )
    lastOffset -= 1
  return formatDateRange(start, addDays(start, lastOffset))
}

/** "08:30". */
export const formatTime = (date: Date) => fmt(date, "HH:mm")

/** "08:30 – 10:00". */
export const formatTimeRange = (start: Date, end: Date) =>
  `${formatTime(start)} – ${formatTime(end)}`

/** "2h00", "1h30", "45 min". */
export function formatDuration(start: Date, end: Date): string {
  const minutes = Math.max(0, differenceInMinutes(end, start))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`
}

/** "Aujourd'hui", "Demain", "Hier" or "Lundi 14 décembre". */
export function formatDayHeading(date: Date, now: Date): string {
  if (isSameDay(date, now)) return "Aujourd'hui"
  if (isSameDay(date, addDays(now, 1))) return "Demain"
  if (isSameDay(date, addDays(now, -1))) return "Hier"
  const pattern =
    date.getFullYear() === now.getFullYear()
      ? "EEEE d MMMM"
      : "EEEE d MMMM yyyy"
  return capitalize(fmt(date, pattern))
}

/** "Vendredi 11 décembre 2026". */
export const formatLongDate = (date: Date) =>
  capitalize(fmt(date, "EEEE d MMMM yyyy"))

/** "Dans 25 min", "Dans 2 h 05", "Demain à 08:30", "Lun. 14 déc. à 08:30". */
export function formatCountdown(start: Date, now: Date): string {
  const minutes = differenceInMinutes(start, now)
  if (minutes <= 0) return "Maintenant"
  if (minutes < 60) return `Dans ${minutes} min`
  if (isSameDay(start, now) && minutes < 12 * 60)
    return `Dans ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`
  if (isSameDay(start, now)) return `Aujourd'hui à ${formatTime(start)}`
  if (isSameDay(start, addDays(now, 1))) return `Demain à ${formatTime(start)}`
  return capitalize(`${fmt(start, "EEE d MMM")} à ${formatTime(start)}`)
}

/**
 * "Lun. 14 déc. 2026, 08:30 – 10:00", only the day of an all-day class. In French, the
 * language of the calendar, unless the page has another one: "Mon, Dec 14, 2026".
 */
export function formatClassDate(
  {
    start,
    end,
    allDay = false,
  }: { start: string; end: string | null; allDay?: boolean },
  language = "fr",
): string {
  const interval = eventInterval({ start, end: end ?? start, allDay })
  const day = language.startsWith("en")
    ? format(interval.start, "EEE, MMM d, yyyy")
    : capitalize(fmt(interval.start, "EEE d MMM yyyy"))
  if (allDay) return day
  return end
    ? `${day}, ${formatTimeRange(interval.start, interval.end)}`
    : `${day}, ${formatTime(interval.start)}`
}

/** "Lun." … "Dim." column labels of a Monday-first week. */
export const weekdayShortLabels = (anchor: Date) => {
  const { start } = weekRange(anchor)
  return Array.from({ length: 7 }, (_, index) =>
    capitalize(fmt(addDays(start, index), "EEEEEE")),
  )
}

export const formatMonthTitle = (date: Date) =>
  capitalize(fmt(date, "MMMM yyyy"))

export const formatDayKey = (date: Date) => format(date, "yyyy-MM-dd")

/**
 * The toolbar title: the short month on phones (the week strip shows the days), the
 * week for the agenda, else the visible days of the view.
 */
export function formatToolbarTitle(
  view: CalendarViewMode,
  anchor: Date,
  events: readonly CalendarEventData[],
  mobile: boolean,
): string {
  if (mobile)
    return view === "agenda"
      ? formatViewTitle("week", anchor)
      : capitalize(fmt(anchor, "MMM yyyy"))
  const hidden =
    view === "workWeek"
      ? computeWorkWeekHiddenDays(
          eventsInRange(events, weekRange(anchor)),
          anchor,
        )
      : []
  return formatViewTitle(view === "agenda" ? "week" : view, anchor, hidden)
}

export type DaySchedule<T> = {
  date: Date
  /** Each event clipped to the day, all-day events first, then by start. */
  items: { event: T; start: Date; end: Date }[]
}

/** The days of `range` with the part of every event that falls on them. */
export function eventsByDay<T extends CalendarEventData>(
  events: readonly T[],
  range: DateRange,
): DaySchedule<T>[] {
  const withIntervals = events.map((event) => ({
    event,
    interval: eventInterval(event),
  }))
  const days: DaySchedule<T>[] = []
  for (
    let date = startOfDay(range.start);
    date < range.end;
    date = addDays(date, 1)
  ) {
    const day = { start: date, end: addDays(date, 1) }
    const items = withIntervals
      .filter(({ interval }) => overlaps(interval, day))
      .map(({ event, interval }) => ({
        event,
        start: interval.start < day.start ? day.start : interval.start,
        end: interval.end > day.end ? day.end : interval.end,
      }))
      .sort(
        (a, b) =>
          Number(b.event.allDay) - Number(a.event.allDay) ||
          a.start.getTime() - b.start.getTime(),
      )
    days.push({ date, items })
  }
  return days
}

/** The clock of the browser, and its days. */
export const browserClock: StudentClock & FormClock = {
  clock: intlClock,
  isSameDay,
  /** Read each time: a student who travels keeps the page open. */
  get zone() {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone
  },
}
