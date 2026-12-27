import {
  type EventFormValues,
  eventFormValuesOf,
  type Repeat,
} from "@timecalendar/client-core/events"

import { isoToDate, nullToUndef } from "@/db"
import type { EventDate } from "@/features/calendar/data"

import type { EventSeries, PersonalEventRow as Row } from "./dates"

// The domain type the feature exposes, and the pure row→domain mapper that
// isolates the TEXT-ISO storage format (D4) from ergonomic domain types (D7).
//
// The row type is Drizzle's inferred shape (TEXT ISO-8601 date strings); the
// domain type exposes `Date` for the three timestamps, so consumers never touch
// the string format. The mapper is pure (no `db`) so it unit-tests exhaustively
// without any SQLite mock.

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
type PersonalEventRow = Omit<Row, "exam" | "fieldStates" | "repeat" | "partOf">

/** With a day, its hours are those of this date and not of the whole series. */
export interface PersonalEvent extends EventDate {
  title: string
  color: string
  startsAt: Date
  endsAt: Date
  exportedAt: Date
  location: string | undefined
  description: string | undefined
  /** Not there for an event that shows once. */
  series?: EventSeries | undefined
}

/** An event that the student adds. */
export interface NewPersonalEvent extends PersonalEvent {
  /** How it repeats. Its hours are then those of the first date. */
  repeat?: Repeat | undefined
}

// Parse a stored row into the domain type: TEXT ISO strings → Date, null
// location/description → undefined.
export function rowToEvent(row: PersonalEventRow): PersonalEvent {
  return {
    uid: row.uid,
    ...(row.day !== undefined && { day: row.day }),
    ...(row.series && { series: row.series }),
    title: row.title,
    color: row.color,
    startsAt: isoToDate(row.startsAt),
    endsAt: isoToDate(row.endsAt),
    exportedAt: isoToDate(row.exportedAt),
    location: nullToUndef(row.location),
    description: nullToUndef(row.description),
  }
}

/** What the form of an event shows. */
export const formValuesOf = (event: PersonalEvent): EventFormValues =>
  eventFormValuesOf({
    title: event.title,
    color: event.color,
    time: { startsAt: event.startsAt, endsAt: event.endsAt },
    location: event.location ?? null,
    description: event.description ?? null,
  })
