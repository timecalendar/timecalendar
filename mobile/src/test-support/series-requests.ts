import {
  type AskedQuestion,
  dateFormValuesOf,
  type EventFormValues,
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
const DAY_MS = 24 * 60 * 60 * 1000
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
    form: { opened, saved: { ...opened, ...changes(opened) } },
  })
export const rename = change(() => ({ title: "Handball" }))
export const moveBy = (days: number) =>
  change(({ startsAt, endsAt }) => ({
    startsAt: new Date(startsAt.getTime() + days * DAY_MS),
    endsAt: new Date(endsAt.getTime() + days * DAY_MS),
  }))

export function requestOn(
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
): SeriesRequest {
  const date = shownDates().find(({ date: one }) =>
    one.startsAt.toISOString().startsWith(`2026-${day}`),
  )?.date
  if (!date) throw new Error(`No date on ${day}`)
  return {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
    edit: editOf(dateFormValuesOf(date)),
  }
}

export function ask(request: SeriesRequest): AskedQuestion {
  const first = askSeries(request, ZONE)
  if (first.status !== "asked") throw new Error(`Nothing to ask`)
  return first.asked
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
