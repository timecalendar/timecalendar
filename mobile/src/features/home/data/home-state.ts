import type { CalendarEvent } from "@/features/calendar/data"

// What Home shows as a whole, decided before any section renders, so the
// screen changes shape by state instead of stacking empty sections.
//
// - `loading`: the calendars or the events have not been read yet. Only the
//   date title shows: never a setup screen that a slow read would take back.
// - `setup`: no timetable is connected and the event window holds nothing (a
//   brand-new student). One centered import call to action, nothing else.
// - `agenda`: everything else, including personal events without a timetable
//   (the import offer then shrinks to one row) and a failed calendar read (it
//   says nothing about whether a timetable exists, so it never offers setup).
export type HomeMode = "loading" | "setup" | "agenda"

export function homeMode({
  calendarsReady,
  calendarsFailed,
  calendarCount,
  eventsLoaded,
  eventCount,
}: {
  calendarsReady: boolean
  calendarsFailed: boolean
  calendarCount: number
  eventsLoaded: boolean
  eventCount: number
}): HomeMode {
  if (!calendarsReady || !eventsLoaded) return "loading"
  if (!calendarsFailed && calendarCount === 0 && eventCount === 0) {
    return "setup"
  }
  return "agenda"
}

/**
 * Why the shown events may be stale, most urgent first (the Calendar's
 * precedence): no network, then a failed refresh. Only a held timetable syncs,
 * so without one there is nothing to report.
 */
export type HomeSyncStatus = "offline" | "sync-error"

export function homeSyncStatus({
  isOnline,
  isError,
  calendarCount,
}: {
  isOnline: boolean
  isError: boolean
  calendarCount: number
}): HomeSyncStatus | undefined {
  if (calendarCount === 0) return undefined
  if (!isOnline) return "offline"
  if (isError) return "sync-error"
  return undefined
}

/** The newest server update among the held calendars, if any. */
export function latestCalendarUpdate(
  calendars: readonly { lastUpdatedAt: Date }[],
): Date | undefined {
  let latest: Date | undefined
  for (const { lastUpdatedAt } of calendars) {
    if (Number.isNaN(lastUpdatedAt.getTime())) continue
    if (latest === undefined || lastUpdatedAt > latest) latest = lastUpdatedAt
  }
  return latest
}

/**
 * The shared school name when every held calendar with a school belongs to
 * the same institution, else undefined.
 */
export function singleSchoolName(
  calendars: readonly { schoolName?: string | undefined }[],
): string | undefined {
  let found: string | undefined
  for (const calendar of calendars) {
    const trimmed = calendar.schoolName?.trim()
    if (trimmed === undefined || trimmed.length === 0) continue
    if (found === undefined) found = trimmed
    else if (found !== trimmed) return undefined
  }
  return found
}

/** Latest end time among non-canceled timed events, for day-pace copy. */
export function lastTimedEnd(
  timed: readonly CalendarEvent[],
): Date | undefined {
  let latest: Date | undefined
  for (const event of timed) {
    if (event.canceled) continue
    if (latest === undefined || event.endsAt > latest) latest = event.endsAt
  }
  return latest
}

/**
 * Whether today still holds a class that takes place. Personal events never
 * hold the day open: a late gym session stays listed, but once the last class
 * is over the evening already looks ahead to the next active day.
 */
export function classesRemain(remaining: readonly CalendarEvent[]): boolean {
  return remaining.some(
    (event) => !event.canceled && event.identity.source !== "personal",
  )
}

/**
 * When to confirm the shown timetable is fresh ("Updated 09:38"): a held
 * timetable whose last update is known and that no stale status (offline,
 * failed refresh) already speaks for. An empty window shows it too, so a
 * student importing during the holidays sees the import landed.
 */
export function homeUpdatedAt({
  syncStatus,
  calendarCount,
  updatedAt,
}: {
  syncStatus: HomeSyncStatus | undefined
  calendarCount: number
  updatedAt: Date | undefined
}): Date | undefined {
  if (calendarCount === 0 || syncStatus !== undefined) return undefined
  return updatedAt
}
