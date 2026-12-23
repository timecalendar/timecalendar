import {
  type ClassMarkRecord,
  copyClass,
  findClass,
  indexTimetable,
  matchClassMarks,
} from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"
import { describe, expect, it } from "vitest"
import { parseSyncedCalendars } from "../data/mappers/calendars"
import type { SavedCalendar } from "../types"
import { mergeVisibleEvents } from "./workspaceEvents"

// The table of examples of the package, run on the classes as the website holds
// them: read by its parser, then merged from every calendar.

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
function openTimetable(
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
        event.uid === uid.trim() &&
        event.start === new Date(start).toISOString() &&
        event.calendarId === calendarId,
    )
  }
  return { events, eventOf, timetable: indexTimetable(events, calendars) }
}

/** The website drops an event without id, title or valid start. */
const isShown = (name: string) => {
  const { uid = "", title = "", start = "", end = "" } = classes[name] ?? {}
  return (
    uid.trim() !== "" &&
    title.trim() !== "" &&
    Number.isFinite(Date.parse(start)) &&
    Number.isFinite(Date.parse(end))
  )
}

describe("the website finds a class as the shared rules do", () => {
  it.each(
    examples.changes.filter(({ before, after }) =>
      [...before, ...after].every(isShown),
    ),
  )("follows a class: $name", ({ before, after, expected, ...example }) => {
    const past = openTimetable(before)
    const edited = past.eventOf(0)
    if (!edited) throw new Error("The website dropped the class")
    const today = openTimetable(after, example)

    const match = findClass(copyClass(edited, past.timetable), today.timetable)
    expect(match?.rule).toBe(expected?.rule)
    expect(new Set(match?.events)).toEqual(
      new Set(expected?.found.map(today.eventOf)),
    )
  })

  it.each(examples.marks)("finds marks: $name", (example) => {
    const { events, eventOf, timetable } = openTimetable(
      example.timetable,
      example,
    )
    const { marksOf, notFound } = matchClassMarks(
      example.records as ClassMarkRecord[],
      timetable,
    )
    const { marked } = example.expected
    marked.forEach(({ found, records, ...fields }) => {
      for (const rank of found) {
        const event = eventOf(rank)
        const marks = event && marksOf(event)
        expect(marks).toMatchObject(fields)
        expect(marks?.records.map(({ key }) => key)).toEqual(records)
      }
    })
    expect(events.filter((event) => marksOf(event))).toHaveLength(
      marked.flatMap(({ found }) => found).length,
    )
    expect(notFound.map(({ key }) => key)).toEqual(example.expected.notFound)
  })
})
