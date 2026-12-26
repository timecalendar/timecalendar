import type { EventSeries } from "@/features/personal-events/data"

import type { EventDate } from "./event-date"

export type CalendarEventSource = "synced" | "personal"

/** The day is only there for a date of an event of the student that repeats. */
export interface CalendarEventIdentityV1 extends EventDate {
  source: CalendarEventSource
}

interface CalendarEventBaseV1 {
  version: 1
  identity: CalendarEventIdentityV1
  /** Compatibility alias used by existing Home/Agenda routes. */
  id: string
  title: string | undefined
  /**
   * The feed title before a subject override renamed the event, set only when
   * one did — keyword-based exam detection still reads it ("Partiel INF3042"
   * renamed "Algorithmique" is still the exam).
   */
  readonly originalTitle?: string | undefined
  /** Validated #RRGGBB surface input. */
  color: string
  location: string | undefined
  description: string | undefined
  teachers: readonly string[]
  tags: readonly string[]
  canceled: boolean
  userCalendarId: string | undefined
  /** Only for an event of the student that repeats, and for its changed dates. */
  readonly series?: EventSeries | undefined
}

export interface TimedCalendarEventV1 extends CalendarEventBaseV1 {
  kind: "timed"
  allDay: false
  startsAt: Date
  endsAt: Date
}

export interface DateOnlyCalendarEventV1 extends CalendarEventBaseV1 {
  kind: "date-only"
  allDay: true
  /** Floating Gregorian civil day, YYYY-MM-DD. */
  startDay: string
  /** Exclusive floating Gregorian civil day, YYYY-MM-DD. */
  endDay: string
  /** UTC-midnight compatibility values for existing Home/Agenda formatters. */
  startsAt: Date
  endsAt: Date
}

/** Validated, schema-versioned calendar rendering domain. */
export type CalendarEvent = TimedCalendarEventV1 | DateOnlyCalendarEventV1
