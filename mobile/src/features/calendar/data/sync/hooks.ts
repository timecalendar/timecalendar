import {
  and,
  calendarEvents,
  db,
  eq,
  gt,
  gte,
  inArray,
  lt,
  or,
  sql,
  useLiveQuery,
} from "@/db"
import { decodeSyncedEventRows } from "@/features/calendar/data/event-decoder"
import type { CalendarEvent } from "@/features/calendar/data/types"

// Reactive read over the seam's useLiveQuery (re-exported from @/db, never a
// direct drizzle-orm import): re-renders the calendar views when a sync's
// replaceAll mutates the calendar_events table. It reads the whole (small) table
// live and maps row→domain — range filtering happens ONCE in useCalendarEvents (it
// merges these with personal events and filters the combined set, so filtering here
// too would be redundant).
export function useSyncedEvents(): CalendarEvent[] {
  const { data } = useLiveQuery(db.select().from(calendarEvents))
  return [...decodeSyncedEventRows(data).accepted]
}

/**
 * Targeted primary-key lookup for a small known set of synced event UIDs
 * (e.g. Hidden Events): avoids reading and decoding the entire calendar_events
 * table just to resolve a handful of hidden occurrences.
 */
export function useSyncedEventsByUids(
  uids: readonly string[],
): CalendarEvent[] {
  const unique = [...new Set(uids)].sort()
  const key = unique.join("\0")
  const { data } = useLiveQuery(
    db
      .select()
      .from(calendarEvents)
      .where(
        unique.length === 0 ? sql`0` : inArray(calendarEvents.uid, unique),
      ),
    [key],
  )
  return unique.length === 0 ? [] : [...decodeSyncedEventRows(data).accepted]
}

export function selectSyncedTimedRowsInRange(range: { from: Date; to: Date }) {
  const fromIso = range.from.toISOString()
  const toIso = range.to.toISOString()
  return db
    .select()
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.allDay, false),
        // One range bound on `starts_at` so `calendar_events_range_idx`
        // (all_day, starts_at, ends_at) serves the scan; the `gte` arm keeps a
        // zero-duration point event starting exactly at `from`.
        lt(calendarEvents.startsAt, toIso),
        or(
          gt(calendarEvents.endsAt, fromIso),
          gte(calendarEvents.startsAt, fromIso),
        ),
      ),
    )
}

// Date-only rows are floating civil days stored as UTC midnights: the range is
// civil days [fromDay, toDay), compared as UTC-midnight ISO strings and never
// shifted by a display zone.
export function selectSyncedDateOnlyRowsInRange(range: {
  fromDay: string
  toDay: string
}) {
  const fromDayIso = `${range.fromDay}T00:00:00.000Z`
  const toDayIso = `${range.toDay}T00:00:00.000Z`
  return db
    .select()
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.allDay, true),
        // Half-open civil-day intersection, index-served like the timed read.
        lt(calendarEvents.startsAt, toDayIso),
        gt(calendarEvents.endsAt, fromDayIso),
      ),
    )
}

export interface SyncedEventRowRange {
  instant: { from: Date; to: Date }
  civil: { fromDay: string; toDay: string }
}

export function useSyncedEventRowsInRange(range: SyncedEventRowRange) {
  const fromIso = range.instant.from.toISOString()
  const toIso = range.instant.to.toISOString()
  const fromDayIso = `${range.civil.fromDay}T00:00:00.000Z`
  const toDayIso = `${range.civil.toDay}T00:00:00.000Z`
  const timed = useLiveQuery(selectSyncedTimedRowsInRange(range.instant), [
    `timed:${fromIso}:${toIso}`,
  ])
  const dateOnly = useLiveQuery(selectSyncedDateOnlyRowsInRange(range.civil), [
    `date-only:${fromDayIso}:${toDayIso}`,
  ])

  return {
    timedRows: timed.data,
    dateOnlyRows: dateOnly.data,
    error: timed.error ?? dateOnly.error,
    ready: timed.updatedAt !== undefined && dateOnly.updatedAt !== undefined,
    revision: `${timed.updatedAt?.getTime() ?? "pending"}:${dateOnly.updatedAt?.getTime() ?? "pending"}`,
  }
}
