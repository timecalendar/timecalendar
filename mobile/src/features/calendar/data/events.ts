import { useEffect, useState } from "react"

import {
  readUserCalendars,
  type UserCalendar,
  useUserCalendarsSnapshot,
} from "@/features/calendar-sources/data"
import type { HiddenEventsSet } from "@/features/class-marks/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  readPersonalEventRowsInRange,
  readWrongPersonalEventRowsInRange,
  type StoredEvents,
  usePersonalEventRowsInRange,
} from "@/features/personal-events"
import {
  readSubjectOverrides,
  type SubjectOverrideMap,
  toSubjectOverrideMap,
  useSubjectOverrideSnapshot,
  withSubjectOverrides,
} from "@/features/subject-customization/data"

import { utcDayKey } from "./day-key"
import { type EventDate, eventKey } from "./event-date"
import {
  type CalendarEventRejectionCounts,
  decodePersonalEventRows,
  decodeSyncedEventRows,
  type DecodeOptions,
} from "./event-decoder"
import { type HiddenEventFilter, isHiddenByUser } from "./hidden-filter"
import { createCalendarRejectionReporter } from "./rejection-diagnostics"
import {
  selectSyncedDateOnlyRowsInRange,
  selectSyncedTimedRowsInRange,
  selectSyncedWrongRowsInRange,
  useSyncedEventRowsInRange,
} from "./sync/hooks"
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

/** What the student keeps on screen, ready to be asked for each event. */
export function visibilityOf(
  { uidHiddenEvents, namedHiddenEvents }: HiddenEventsSet,
  calendars: readonly Pick<UserCalendar, "id" | "visible">[],
): CalendarVisibilityFilter {
  const visibleCalendarIds = new Set<string>()
  for (const calendar of calendars) {
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  return {
    hiddenUids: new Set(uidHiddenEvents),
    hiddenNames: new Set(namedHiddenEvents),
    visibleCalendarIds,
  }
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
  // One that ends before it starts, for who asked for it: one of its two days is enough.
  if (event.kind === "date-only" && event.endDay <= event.startDay)
    return event.endDay < civil.toDay && event.startDay >= civil.fromDay
  if (event.endsAt < event.startsAt)
    return event.endsAt < range.to && event.startsAt >= range.from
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

interface ShownEventsInput extends HiddenEventsSet {
  calendars: readonly Pick<UserCalendar, "id" | "visible">[]
  subjects: SubjectOverrideMap
  fromMs: number
  toMs: number
  fromDay: string
  toDay: string
  withCanceled: boolean
}

/** The events of a range as the student wants them: what is hidden, names and colors. */
function selectShownEvents(
  decoded: readonly CalendarEvent[],
  {
    uidHiddenEvents,
    namedHiddenEvents,
    calendars,
    subjects,
    fromMs,
    toMs,
    fromDay,
    toDay,
    withCanceled,
  }: ShownEventsInput,
): readonly CalendarEvent[] {
  const visibility = visibilityOf(
    { uidHiddenEvents, namedHiddenEvents },
    calendars,
  )
  const range = between(fromMs, toMs)
  const civil = { fromDay, toDay }
  const visibleEvents = decoded.filter(
    (event) =>
      (withCanceled
        ? isShownByUser(event, visibility)
        : isVisibleCalendarEvent(event, visibility)) &&
      eventIntersectsRange(event, range, civil),
  )
  // Subject overrides apply AFTER the filter (hide-by-name matches the feed
  // title) and before any presentation, so Home and Agenda tiles take the
  // custom title and color through the regular event appearance.
  return withSubjectOverrides(visibleEvents, subjects)
}

/**
 * The events that `useCalendarEventsSnapshot` gives, read once and without React. It
 * throws when the database cannot be read. Never call it while a screen draws. With
 * `withWrongHours`, the events that end before they start are there too, as they are.
 */
export function readCalendarEvents(
  range: DateRange,
  hidden: HiddenEventsSet,
  { withWrongHours = false }: DecodeOptions = {},
): readonly CalendarEvent[] {
  const fromDay = range.civilFromDay ?? utcDayKey(range.from)
  const toDay = range.civilToDay ?? utcDayKey(range.to)
  const synced = decodeSyncedEventRows(
    uniqueByUid([
      ...selectSyncedTimedRowsInRange(range).all(),
      ...selectSyncedDateOnlyRowsInRange({ fromDay, toDay }).all(),
      ...(withWrongHours
        ? selectSyncedWrongRowsInRange({
            instant: range,
            civil: { fromDay, toDay },
          }).all()
        : []),
    ]),
    { withWrongHours },
  )
  const personal = decodePersonalEventRows(
    uniqueByUid([
      ...readPersonalEventRowsInRange(range),
      ...(withWrongHours ? readWrongPersonalEventRowsInRange(range) : []),
    ]),
    { withWrongHours },
  )
  return selectShownEvents([...synced.accepted, ...personal.accepted], {
    ...hidden,
    calendars: readUserCalendars(),
    subjects: toSubjectOverrideMap(readSubjectOverrides()),
    fromMs: range.from.getTime(),
    toMs: range.to.getTime(),
    fromDay,
    toDay,
    withCanceled: false,
  })
}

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

  const events = selectShownEvents(decoded.events, {
    uidHiddenEvents,
    namedHiddenEvents,
    calendars: calendarSources.calendars,
    subjects: subjects.map,
    fromMs,
    toMs,
    fromDay,
    toDay,
    withCanceled,
  })
  // Not ready until the overrides are read, so the feed title never flashes first.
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
      filtered: decoded.events.length - events.length,
    },
  }
}

export function useCalendarEvents(range: DateRange): CalendarEvent[] {
  return [...useCalendarEventsSnapshot(range).events]
}
