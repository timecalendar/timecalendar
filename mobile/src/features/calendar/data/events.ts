import { useEffect, useState } from "react"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  type StoredEvents,
  usePersonalEventRowsInRange,
} from "@/features/personal-events"
import {
  useSubjectOverrideSnapshot,
  withSubjectOverrides,
} from "@/features/subject-customization/data"

import { utcDayKey } from "./day-key"
import { type EventDate, eventKey } from "./event-date"
import {
  type CalendarEventRejectionCounts,
  decodePersonalEventRows,
  decodeSyncedEventRows,
} from "./event-decoder"
import { type HiddenEventFilter, isHiddenByUser } from "./hidden-filter"
import { createCalendarRejectionReporter } from "./rejection-diagnostics"
import { useSyncedEventRowsInRange } from "./sync/hooks"
import { type CalendarEvent } from "./types"

export interface DateRange {
  from: Date
  to: Date
  civilFromDay?: string
  civilToDay?: string
}

export interface CalendarEventsSnapshot {
  events: readonly CalendarEvent[]
  /** Where the dates of the student's own events come from: a list that shows a series
   * once reads its next date there. */
  stored: StoredEvents
  ready: boolean
  error: Error | undefined
  revision: string
  rejectedCounts: CalendarEventRejectionCounts
  counts: {
    queriedSyncedTimed: number
    queriedSyncedDateOnly: number
    queriedPersonal: number
    accepted: number
    filtered: number
  }
}

export interface CalendarVisibilityFilter extends HiddenEventFilter {
  /** `user_calendars.id` of every calendar the user keeps visible. */
  visibleCalendarIds: ReadonlySet<string>
}

/**
 * Whether the user keeps this event's source on screen: not hidden (by uid, or
 * by its FEED title) and on a visible calendar. A personal event is always
 * shown. Evaluate it on the decoded feed event, BEFORE any subject override
 * renames it: hide-by-name matches the title the feed sent, so renaming a
 * hidden course must not bring it back.
 */
export function isShownByUser(
  event: Pick<CalendarEvent, "identity" | "title" | "userCalendarId">,
  filter: CalendarVisibilityFilter,
): boolean {
  if (event.identity.source === "personal") return true
  if (isHiddenByUser(event, filter)) return false
  return (
    event.userCalendarId !== undefined &&
    filter.visibleCalendarIds.has(event.userCalendarId)
  )
}

/**
 * The visibility rule of every surface that lists what takes place (Home,
 * Search, the Tasks hub, reminders, widgets): not cancelled, and shown by the
 * user (see isShownByUser). The Calendar tab alone shows a cancelled class,
 * crossed out.
 */
export function isVisibleCalendarEvent(
  event: Pick<
    CalendarEvent,
    "identity" | "title" | "userCalendarId" | "canceled"
  >,
  filter: CalendarVisibilityFilter,
): boolean {
  return !event.canceled && isShownByUser(event, filter)
}

function addCounts(
  left: CalendarEventRejectionCounts,
  right: CalendarEventRejectionCounts,
): CalendarEventRejectionCounts {
  return {
    "invalid-identity": left["invalid-identity"] + right["invalid-identity"],
    "invalid-start": left["invalid-start"] + right["invalid-start"],
    "invalid-end": left["invalid-end"] + right["invalid-end"],
    "reversed-range": left["reversed-range"] + right["reversed-range"],
    "invalid-date-range":
      left["invalid-date-range"] + right["invalid-date-range"],
  }
}

function eventIntersectsRange(
  event: CalendarEvent,
  range: DateRange,
  civil: { fromDay: string; toDay: string },
): boolean {
  return event.kind === "date-only"
    ? event.startDay < civil.toDay && event.endDay > civil.fromDay
    : event.startsAt.getTime() === event.endsAt.getTime()
      ? event.startsAt >= range.from && event.startsAt < range.to
      : event.startsAt < range.to && event.endsAt > range.from
}

export function intersectsRange(
  event: CalendarEvent,
  range: DateRange,
): boolean {
  return eventIntersectsRange(event, range, {
    fromDay: range.civilFromDay ?? utcDayKey(range.from),
    toDay: range.civilToDay ?? utcDayKey(range.to),
  })
}

// Keep one row per uid (each table's primary key), and per date of an event that
// repeats. Keyed on the TRIMMED uid: the decoder trims it into the event id, so a
// legacy whitespace-padded " a " and "a" would otherwise render as two events with one
// id (duplicated Home tiles, a crashed overlap layout). First row wins. A blank uid is
// left for the decoder to reject as an invalid identity. Shared by the Home snapshot
// read and the calendar window reader so both paths dedupe identically.
export function uniqueByUid<Row extends EventDate>(
  rows: readonly Row[],
): Row[] {
  const byKey = new Map<string, Row>()
  const blank: Row[] = []
  for (const row of rows) {
    const uid = typeof row.uid === "string" ? row.uid.trim() : ""
    const key = eventKey({ uid, day: row.day })
    if (uid.length === 0) blank.push(row)
    else if (!byKey.has(key)) byKey.set(key, row)
  }
  return [...byKey.values(), ...blank]
}

function useRejectedRowDiagnostics(
  ready: boolean,
  revision: string,
  counts: CalendarEventRejectionCounts,
): void {
  const [reporter] = useState(createCalendarRejectionReporter)
  useEffect(() => {
    if (ready) reporter.report(revision, counts)
  }, [counts, ready, reporter, revision])
}

const between = (fromMs: number, toMs: number) => ({
  from: new Date(fromMs),
  to: new Date(toMs),
})

/**
 * Bounded, validated, shared local Calendar read. It leaves cancelled classes
 * out unless `withCanceled` asks for them: only a surface that draws them
 * crossed out does.
 */
export function useCalendarEventsSnapshot(
  range: DateRange,
  { withCanceled = false }: { withCanceled?: boolean } = {},
): CalendarEventsSnapshot {
  return useEventsBetween(
    range.from.getTime(),
    range.to.getTime(),
    range.civilFromDay ?? utcDayKey(range.from),
    range.civilToDay ?? utcDayKey(range.to),
    withCanceled,
  )
}

// The React Compiler keeps the classes, already decoded, until a row or a setting
// changes. It needs two things for that, or each draw of a screen decodes all of them:
// - numbers and texts as arguments. The screens make the dates of their range again at
//   each draw, and the compiler compares objects;
// - nothing made before a read and used after it.
function useEventsBetween(
  fromMs: number,
  toMs: number,
  fromDay: string,
  toDay: string,
  withCanceled: boolean,
): CalendarEventsSnapshot {
  const synced = useSyncedEventRowsInRange({
    instant: between(fromMs, toMs),
    civil: { fromDay, toDay },
  })
  const personal = usePersonalEventRowsInRange(between(fromMs, toMs))
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const calendarSources = useUserCalendarsSnapshot()
  const subjects = useSubjectOverrideSnapshot()

  const syncedDecoded = decodeSyncedEventRows(
    uniqueByUid([...synced.timedRows, ...synced.dateOnlyRows]),
  )
  const personalDecoded = decodePersonalEventRows(uniqueByUid(personal.rows))
  const decoded = {
    events: [...syncedDecoded.accepted, ...personalDecoded.accepted],
    rejectedCounts: addCounts(
      syncedDecoded.rejectedCounts,
      personalDecoded.rejectedCounts,
    ),
  }

  const hiddenUids = new Set(uidHiddenEvents)
  const hiddenNames = new Set(namedHiddenEvents)
  const visibleCalendarIds = new Set<string>()
  for (const calendar of calendarSources.calendars) {
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  const visibility = { hiddenUids, hiddenNames, visibleCalendarIds }
  const range = between(fromMs, toMs)
  const civil = { fromDay, toDay }
  const visibleEvents = decoded.events.filter(
    (event) =>
      (withCanceled
        ? isShownByUser(event, visibility)
        : isVisibleCalendarEvent(event, visibility)) &&
      eventIntersectsRange(event, range, civil),
  )
  // Subject overrides apply AFTER the filter (hide-by-name matches the feed
  // title) and before any presentation, so Home and Agenda tiles take the
  // custom title and color through the regular event appearance. Not ready
  // until the overrides are read, so the feed title never flashes first.
  const events = withSubjectOverrides(visibleEvents, subjects.map)
  const ready =
    synced.ready && personal.ready && calendarSources.ready && subjects.ready
  const revision = `${synced.revision}:${personal.revision}:${calendarSources.revision}:${subjects.signature}`
  useRejectedRowDiagnostics(ready, revision, decoded.rejectedCounts)

  return {
    events,
    stored: personal.stored,
    ready,
    // A failed user_calendars read empties visibleCalendarIds (every event is
    // filtered out): surface it so consumers never act on that empty list.
    // A failed subject_overrides read degrades to feed titles; surface it too.
    error:
      synced.error ?? personal.error ?? calendarSources.error ?? subjects.error,
    revision,
    rejectedCounts: decoded.rejectedCounts,
    counts: {
      queriedSyncedTimed: synced.timedRows.length,
      queriedSyncedDateOnly: synced.dateOnlyRows.length,
      queriedPersonal: personal.rows.length,
      accepted: decoded.events.length,
      filtered: decoded.events.length - visibleEvents.length,
    },
  }
}

export function useCalendarEvents(range: DateRange): CalendarEvent[] {
  return [...useCalendarEventsSnapshot(range).events]
}
