import { indexTimetable } from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"
import { mergeVisibleEvents } from "../business/workspaceEvents"
import { parseSyncedCalendars } from "../data/mappers/calendars"
import type { SavedCalendar } from "../types"

// The classes of the examples of the package, as the website holds them: read by
// its parser, then merged from every calendar.

type FeedClass = {
  uid: string
  title: string
  start: string
  end: string
  location: string | null
  calendarId: string
}
const classes: Record<string, FeedClass> = examples.classes

/**
 * The timetable the website shows, and the class each event comes from. The
 * example names the calendars when one of them shows no class, or is removed.
 */
export function openTimetable(
  names: readonly string[],
  { calendars: saved }: { calendars?: string[] | undefined } = {},
) {
  const feed = names.map((name) => {
    const event = classes[name]
    if (!event) throw new Error(`Unknown class ${name}`)
    return event
  })
  const ids = saved ?? [...new Set(feed.map(({ calendarId }) => calendarId))]
  const synced = parseSyncedCalendars(
    ids.map((id) => ({
      calendar: { id, token: id },
      events: feed
        .filter(({ calendarId }) => calendarId === id)
        .map(({ start, end, ...event }) => ({
          ...event,
          startsAt: start,
          endsAt: end,
        })),
    })),
  )
  const calendars = ids.map((id): SavedCalendar => ({
    id,
    token: id,
    name: id,
    color: "#E91E63",
    visible: true,
  }))
  const events = mergeVisibleEvents(
    calendars,
    ({ id }) => synced.find(({ calendar }) => calendar.id === id)?.events ?? [],
  )
  const eventOf = (rank: number) => {
    const { uid = "", start = "", calendarId } = feed[rank] ?? {}
    return events.find(
      (event) =>
        event.uid === uid &&
        event.start === new Date(start).toISOString() &&
        event.calendarId === calendarId,
    )
  }
  return {
    calendars,
    timetables: Object.fromEntries(
      synced.map(({ calendar, events: own }) => [
        calendar.id,
        { events: own, updatedAt: "" },
      ]),
    ),
    events,
    eventOf,
    timetable: indexTimetable(events, calendars),
  }
}

/** The website drops an event without id, title or valid start. */
export const isShown = (name: string) => {
  const { uid = "", title = "", start = "", end = "" } = classes[name] ?? {}
  return (
    uid.trim() !== "" &&
    title.trim() !== "" &&
    Number.isFinite(Date.parse(start)) &&
    Number.isFinite(Date.parse(end))
  )
}
