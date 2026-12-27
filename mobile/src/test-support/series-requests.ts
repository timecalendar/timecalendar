import {
  type AskedQuestion,
  dateFormValuesOf,
  type EventFormValues,
  seenOf,
  type SeriesAnswer,
  type SeriesEdit,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import { calendarOf } from "@timecalendar/client-core/test/seriesEdits"

import {
  askSeries,
  editSeries,
} from "@/features/personal-events/data/series-edits"

import { readContent } from "./series-content"

// What a student does to a date on screen, by the day where it stands: "10-29".

export const ZONE = "Europe/Paris"
const HOUR_MS = 60 * 60 * 1000
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }

export const shownDates = () => calendarOf(readContent(), RANGE)

/** "10-15 Basketball", with the texts of its tasks. */
export const linesShown = (): string[] =>
  shownDates().map(({ date, tasks }) =>
    [
      date.startsAt.toISOString().slice(5, 10),
      date.event.title,
      ...tasks.map(({ text }) => text),
    ].join(" "),
  )

export const deletion = (): SeriesEdit => ({ do: "delete" })

const change =
  (changes: (opened: EventFormValues) => Partial<EventFormValues>) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: { ...opened, ...changes(opened) }, zone: ZONE },
  })
export const rename = change(() => ({ title: "Handball" }))
/** "Never": the dates that follow are deleted. */
export const stopHere = (opened: EventFormValues): SeriesEdit => ({
  do: "change",
  form: { opened, saved: opened, zone: ZONE },
  repeat: null,
})
/** Its series goes on until this day. */
export const goOnUntil =
  (until: string) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: opened, zone: ZONE },
    repeat: { until },
  })
export const moveHours = (hours: number) =>
  change(({ startsAt, endsAt }) => ({
    startsAt: new Date(startsAt.getTime() + hours * HOUR_MS),
    endsAt: new Date(endsAt.getTime() + hours * HOUR_MS),
  }))
export const moveBy = (days: number) => moveHours(24 * days)

export function requestOn(
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
): SeriesRequest {
  const date = shownDates().find(({ date: one }) =>
    one.startsAt.toISOString().startsWith(`2026-${day}`),
  )?.date
  if (!date) throw new Error(`No date on ${day}`)
  return { ...seenOf(date), edit: editOf(dateFormValuesOf(date)) }
}

export function ask(request: SeriesRequest): AskedQuestion {
  const first = askSeries(request, ZONE)
  if (first.status !== "asked") throw new Error(`Nothing to ask`)
  return first.asked
}

/** From 22 October on, the dates are in a part of their own. */
export const cutOnThe22nd = () => editDates("10-22", rename, "following")

/** That part stops on its first date, and the first series goes on over the others. */
export function giveBackTheOthers() {
  editDates("10-22", stopHere, "following")
  editDates("10-15", goOnUntil("2026-12-17"), "all")
}

/** Asks and answers at once. */
export function editDates(
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
  answer: SeriesAnswer,
) {
  const request = requestOn(day, editOf)
  return editSeries(request, ask(request), answer, ZONE)
}
