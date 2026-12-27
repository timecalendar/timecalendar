import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
  planAnswer,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
  type StudentClock,
} from "../src/events"
import { calendarOf, clock, createIds, receiveAll, textOf } from "./seriesEdits"

// A series and what a student does to a date on their screen, by the day where it stands.

const daysIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone })
export const days = daysIn("Europe/Paris")

export type Student = StudentClock & {
  zone: string
  dayOf: (date: Date) => string
}

/** A student whose screens show this zone, which can be another one than the series has. */
export function studentIn(zone: string): Student {
  const format = daysIn(zone)
  const dayOf = (date: Date) => format.format(date)
  return { zone, clock, dayOf, isSameDay: (a, b) => dayOf(a) === dayOf(b) }
}
export const STUDENT = studentIn("Europe/Paris")
export const NOW = new Date("2026-10-23T12:00:00Z")
export const RANGE = {
  from: new Date("2026-09-01"),
  to: new Date("2027-01-31"),
}

/** Every Thursday at 18:30 in Paris, from 15 October to 12 November 2026. */
export const BASKETS: SeriesContent = {
  events: [
    {
      id: "basket",
      title: "Basket",
      location: null,
      description: null,
      exam: null,
      color: "#1e88e5",
      time: {
        startsAt: new Date("2026-10-15T16:30:00Z"),
        endsAt: new Date("2026-10-15T18:00:00Z"),
      },
      repeat: {
        from: "2026-10-15",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-11-12",
        zone: "Europe/Paris",
      },
      partOf: null,
    },
  ],
  marks: [],
  tasks: [],
}

export function dateOn(content: SeriesContent, day: string) {
  const date = datesBetween(content, RANGE, clock).find(
    ({ startsAt }) => days.format(startsAt) === day,
  )
  if (!date) throw new Error(`No date on ${day}`)
  return date
}

export function requestOn(
  content: SeriesContent,
  day: string,
  edit: SeriesEdit = { do: "delete" },
): SeriesRequest {
  return { ...seenOf(dateOn(content, day)), edit }
}

/** Another title, and other hours when they are given. */
export function changeOn(
  content: SeriesContent,
  day: string,
  hours: number,
  title = "Match",
) {
  const opened = dateFormValuesOf(dateOn(content, day))
  const moved = (time: Date) => new Date(time.getTime() + hours * 3_600_000)
  const saved = {
    ...opened,
    title,
    startsAt: moved(opened.startsAt),
    endsAt: moved(opened.endsAt),
  }
  const form = { opened, saved, zone: "Europe/Paris" }
  return requestOn(content, day, { do: "change", form })
}

export const ask = (
  content: SeriesContent,
  request: SeriesRequest,
  at = NOW,
) => {
  const asked = askAbout(content, request, STUDENT, at)
  if (!asked) throw new Error("Nothing to ask")
  return asked
}

let made = 0

/** The content once another device made its own edit. */
export function editElsewhere(
  content: SeriesContent,
  request: SeriesRequest,
  answer: SeriesAnswer,
) {
  const given = {
    asked: ask(content, request),
    answer,
    ids: { ...createIds(), newId: () => `elsewhere ${(made += 1)}` },
  }
  const planned = planAnswer(content, request, given, STUDENT)
  if (!planned) throw new Error("Not written")
  return receiveAll(content, planned.plan.writes)
}

export const linesOf = (content: SeriesContent) =>
  calendarOf(content, RANGE).map(textOf)

/** What is left once two devices edited the same content, each without the other one. */
export function mergeOf(
  before: SeriesContent,
  one: SeriesContent,
  other: SeriesContent,
): SeriesContent {
  const merge = <T>(listOf: (content: SeriesContent) => readonly T[]) => {
    const [old, mine, theirs] = [before, one, other].map(listOf)
    const isOld = (item: T) => old!.includes(item)
    const idOf = (item: T) => {
      const { id, date } = item as { id?: string; date?: object }
      return id ?? JSON.stringify(date)
    }
    const written = mine!.filter((item) => !isOld(item))
    const ids = new Set(written.map(idOf))
    return [
      ...written,
      ...theirs!.filter(
        (item) =>
          !ids.has(idOf(item)) && (mine!.includes(item) || !isOld(item)),
      ),
    ].filter((item) => {
      const isKnown = old!.some((one) => idOf(one) === idOf(item))
      const isIn = (list: readonly T[]) =>
        list.some((one) => idOf(one) === idOf(item))
      return !isKnown || (isIn(mine!) && isIn(theirs!))
    })
  }
  return {
    events: merge(({ events }) => events),
    marks: merge(({ marks }) => marks),
    tasks: merge(({ tasks }) => tasks),
  }
}
