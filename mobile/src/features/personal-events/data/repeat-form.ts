import {
  type EventFormValues,
  type EventTime,
  findShown,
  intlClock,
  type OpenDate,
  openOf,
  questionOfSeriesEdit,
  readRepeatForm,
  type RepeatForm,
  type RepeatValues,
  type SeriesContent,
} from "@timecalendar/client-core/events"

import { recordUnknownError } from "@/firebase"

import {
  type DateOnScreen,
  type StoredEvents,
  studentClock,
  toSeenDate,
} from "./dates"
import type { DateOfForm } from "./followed-date"
import { selectPersonalEventRow, withMarks } from "./repository"
import { seriesEventsOf } from "./series-edits"

// What the form of an event says of its repetition. `client-core` reads all of it, from the
// rows that the form had last.

/** A date with all that says how it repeats. */
export interface DateInRows {
  content: SeriesContent
  open: OpenDate
}

/** What the form had when it opened, and what it has now. */
export interface TypedEvent {
  opened: EventFormValues
  saved: EventFormValues
}

/** The date where a write finds it. */
export function findInRows(
  { rows, marks }: StoredEvents,
  date: DateOnScreen,
  zone: string,
): DateInRows | null {
  // The tasks change no word of the form.
  const content = { events: seriesEventsOf(rows), marks, tasks: [] }
  const shown = findShown(content, toSeenDate(date), studentClock(zone))
  return shown && { content, open: openOf(shown) }
}

/** The same without a wait: the line of the repetition is there when the form opens. */
export function readInRows(
  date: DateOnScreen,
  zone: string,
): DateInRows | null {
  try {
    const rows = selectPersonalEventRow(date.uid).all()
    return findInRows(withMarks(rows), date, zone)
  } catch (error) {
    // The live read says it again.
    recordUnknownError(error, "Failed to read how an event repeats")
    return null
  }
}

const read = (
  date: DateInRows | null,
  form: TypedEvent,
  repeat: RepeatValues,
  zone: string,
): RepeatForm =>
  readRepeatForm({
    content: date?.content ?? { events: [], marks: [], tasks: [] },
    open: date?.open ?? null,
    form,
    repeat,
    zone,
    clock: intlClock,
  })

/** What a read of the repetition needs to know of the date. */
export type DateToRead = Pick<DateOfForm, "inRows" | "isNewEvent" | "isDeleted">

/**
 * How the event of the form repeats, with what the student picked. A date that was deleted
 * is saved as a new event: with the repetition that the form shows when its series is gone
 * too, and without any when the series is still there.
 */
export function readRepeatOf(
  shown: DateToRead | null,
  form: TypedEvent,
  picked: RepeatValues,
  zone: string,
): RepeatForm {
  if (!shown || shown.isNewEvent) return read(null, form, picked, zone)
  if (!shown.isDeleted) return read(shown.inRows, form, picked, zone)
  const { choice, end, isChanged } = read(shown.inRows, form, picked, zone)
  return { ...read(null, form, { choice, end }, zone), isChanged }
}

/** Whether the form has to say that its changes are for this date alone. */
export function isOnlyThisDate(
  shown: Pick<DateOfForm, "inRows" | "isNewEvent" | "isAway"> | null,
  opened: EventFormValues,
  time: EventTime,
  repeat: RepeatForm["edit"],
  zone: string,
): boolean {
  if (!shown?.inRows || shown.isAway || shown.isNewEvent) return false
  const question = questionOfSeriesEdit({
    ...shown.inRows,
    edit: {
      do: "change",
      form: { opened, saved: { ...opened, ...time }, zone },
      ...(repeat !== undefined && { repeat }),
    },
    clock: intlClock,
  })
  return question?.ask === "nothing" && question.sentence === "onlyThisDate"
}
