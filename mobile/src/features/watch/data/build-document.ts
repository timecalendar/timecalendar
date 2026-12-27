import type { UserCalendar } from "@/features/calendar-sources/data"
import {
  type CalendarEvent,
  dayKey,
  dayKeyToDate,
  shiftDayKey,
} from "@/features/calendar/data"
import { describeEvent, type EventMarks } from "@/features/widgets/data"

import {
  WATCH_DOCUMENT_VERSION,
  type WatchAllDayEventV1,
  type WatchDocumentV1,
  type WatchEventV1,
} from "./document"

/** Today is the first of them. */
export const WATCH_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

/** What the phone holds of these days, read once: a shorter document reads nothing again. */
export interface WatchTimetable extends EventMarks {
  now: Date
  events: readonly CalendarEvent[]
  calendars: readonly Pick<UserCalendar, "id" | "visible" | "lastUpdatedAt">[]
  locale: "fr" | "en"
  timeZone: string
}

/** From the start of today to the midnight after the last day. */
export function watchRange(now: Date, timeZone: string, days = WATCH_DAYS) {
  const civilFromDay = dayKey(now, timeZone)
  const civilToDay = shiftDayKey(civilFromDay, days)
  return {
    from: dayKeyToDate(civilFromDay, timeZone),
    to: dayKeyToDate(civilToDay, timeZone),
    civilFromDay,
    civilToDay,
  }
}

/**
 * The events that are not over. One with wrong hours is over with the later of its two
 * days: nobody knows which hour is the right one.
 */
export function withoutPast<
  Events extends Pick<WatchDocumentV1, "events" | "allDay" | "timeZone">,
>(document: Events, now: Date): Events {
  const today = dayKey(now, document.timeZone)
  const startOfToday = dayKeyToDate(today, document.timeZone).getTime()
  return {
    ...document,
    events: document.events.filter(({ startsAt, endsAt }) => {
      const start = Date.parse(startsAt)
      const end = Date.parse(endsAt)
      return end < start ? start >= startOfToday : end > now.getTime()
    }),
    allDay: document.allDay.filter(({ firstDay, dayAfterLast }) =>
      dayAfterLast <= firstDay ? firstDay >= today : dayAfterLast > today,
    ),
  }
}

const compareTexts = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0

function describe(event: CalendarEvent, marks: EventMarks) {
  return { ...describeEvent(event, marks), teachers: [...event.teachers] }
}

function splitEvents({ events, timeZone, ...marks }: WatchTimetable) {
  const timed: WatchEventV1[] = []
  const allDay: WatchAllDayEventV1[] = []
  for (const event of events) {
    const { startsAt, endsAt } = event
    if (event.kind === "date-only")
      allDay.push({
        ...describe(event, marks),
        firstDay: event.startDay,
        dayAfterLast: event.endDay,
      })
    else if (endsAt.getTime() - startsAt.getTime() >= DAY_MS)
      allDay.push({
        ...describe(event, marks),
        firstDay: dayKey(startsAt, timeZone),
        // The one that ends at midnight does not take the day that begins there.
        dayAfterLast: shiftDayKey(
          dayKey(new Date(endsAt.getTime() - 1), timeZone),
          1,
        ),
      })
    else
      timed.push({
        ...describe(event, marks),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      })
  }
  return {
    // `toISOString()` sorts as a text.
    events: timed.sort(
      (a, b) =>
        compareTexts(a.startsAt, b.startsAt) || compareTexts(a.uid, b.uid),
    ),
    allDay: allDay.sort(
      (a, b) =>
        compareTexts(a.firstDay, b.firstDay) || compareTexts(a.uid, b.uid),
    ),
  }
}

/**
 * The oldest reading among the visible calendars that have a class here, so a calendar that
 * ended last year makes nothing old. When none has one, the newest. Null without a calendar.
 */
function readAge(
  calendars: WatchTimetable["calendars"],
  withClass: ReadonlySet<string | undefined>,
): string | null {
  const visible = calendars.filter((calendar) => calendar.visible)
  const readAt = (some: WatchTimetable["calendars"]) =>
    some.flatMap(({ lastUpdatedAt }) => {
      const time = lastUpdatedAt.getTime()
      return Number.isFinite(time) ? [time] : []
    })
  const ofClasses = readAt(visible.filter(({ id }) => withClass.has(id)))
  if (ofClasses.length > 0)
    return new Date(Math.min(...ofClasses)).toISOString()
  const all = readAt(visible)
  return all.length > 0 ? new Date(Math.max(...all)).toISOString() : null
}

/** The document of version 1 for these days. The two dates of wrong hours count. */
export function buildWatchDocument(
  timetable: WatchTimetable,
  { revision, days = WATCH_DAYS }: { revision: number; days?: number },
): WatchDocumentV1 {
  const { now, calendars, locale, timeZone } = timetable
  const { to, civilToDay } = watchRange(now, timeZone, days)
  const inDays = timetable.events.filter((event) =>
    event.kind === "date-only"
      ? event.startDay < civilToDay || event.endDay < civilToDay
      : event.startsAt < to || event.endsAt < to,
  )
  const { events, allDay } = withoutPast(
    { ...splitEvents({ ...timetable, events: inDays }), timeZone },
    now,
  )
  const isEmpty =
    calendars.length === 0 && events.length === 0 && allDay.length === 0
  const sent = new Set([...events, ...allDay].map(({ uid }) => uid))
  return {
    version: WATCH_DOCUMENT_VERSION,
    revision,
    locale,
    timeZone,
    state: isEmpty ? "empty" : "ready",
    through: (isEmpty ? now : to).toISOString(),
    refreshedAt: readAge(
      calendars,
      new Set(
        inDays.flatMap(({ id, userCalendarId }) =>
          sent.has(id) ? [userCalendarId] : [],
        ),
      ),
    ),
    events,
    allDay,
  }
}

/** The one that takes the classes away from the watch. */
export const buildEmptyDocument = ({
  now,
  revision,
  locale,
  timeZone,
}: Pick<WatchTimetable, "now" | "locale" | "timeZone"> & {
  revision: number
}): WatchDocumentV1 =>
  buildWatchDocument(
    {
      now,
      locale,
      timeZone,
      events: [],
      calendars: [],
      checklistProgress: new Map(),
      examUids: new Set(),
    },
    { revision },
  )
