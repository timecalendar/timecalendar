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
