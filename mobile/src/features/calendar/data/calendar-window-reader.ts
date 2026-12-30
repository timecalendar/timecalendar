import { readUserCalendars } from "@/features/calendar-sources/data"
import {
  type ChecklistProgress,
  type ChecklistProgressMap,
  readChecklistProgress,
} from "@/features/event-checklists"
import { readPersonalEventRowsInRange } from "@/features/personal-events"

import type {
  CalendarWindowRead,
  CalendarWindowReader,
  ChunkRead,
} from "./calendar-window-store"
import { epochDayKey } from "./epoch-day"
import { eventKey } from "./event-date"
import {
  CALENDAR_EVENT_REJECTION_REASONS,
  type CalendarEventRejectionCounts,
  decodePersonalEventRows,
  decodeSyncedEventRows,
} from "./event-decoder"
import { intersectsRange, uniqueByUid } from "./events"
import {
  selectSyncedDateOnlyRowsInRange,
  selectSyncedTimedRowsInRange,
} from "./sync/hooks"
import { CHUNK_DAYS, type ChunkRange, type ChunkStart } from "./window-chunks"

function addCounts(
  left: CalendarEventRejectionCounts,
  right: CalendarEventRejectionCounts,
): CalendarEventRejectionCounts {
  return Object.fromEntries(
    CALENDAR_EVENT_REJECTION_REASONS.map((reason) => [
      reason,
      left[reason] + right[reason],
    ]),
  ) as CalendarEventRejectionCounts
}

// The requested chunks as contiguous runs, in start order: each run is one
// unbroken stretch of days, so its range scan never reaches the unrequested gap
// between two runs (a jump across months must not read the months in between).
function contiguousRuns(chunks: readonly ChunkRange[]): ChunkRange[][] {
  const runs: ChunkRange[][] = []
  for (const chunk of [...chunks].sort((a, b) => a.start - b.start)) {
    const run = runs.at(-1)
    const previous = run?.at(-1)
    if (run !== undefined && previous?.start === chunk.start - CHUNK_DAYS) {
      run.push(chunk)
    } else if (previous?.start !== chunk.start) {
      runs.push([chunk])
    }
  }
  return runs
}

// One range scan per table over a contiguous run. Timed rows are read by
// instant (an overnight event starting before a chunk still reaches it);
// date-only rows by floating civil day, for the all-day lane.
function readRun(run: readonly ChunkRange[]) {
  const first = run[0]!
  const last = run.at(-1)!
  const range = { from: first.from, to: last.to }
  return {
    syncedTimedRows: selectSyncedTimedRowsInRange(range).all(),
    syncedDateOnlyRows: selectSyncedDateOnlyRowsInRange({
      fromDay: epochDayKey(first.start),
      toDay: epochDayKey(last.start + CHUNK_DAYS),
    }).all(),
    personalRows: readPersonalEventRowsInRange(range),
  }
}

// An event spanning the gap between two runs is returned by both scans: keep
// one row per date, under its trimmed uid, via the shared `uniqueByUid` (see ./events).

/**
 * One batched read for every requested chunk: a single range scan per table
 * over each contiguous run of chunks, then one checklist read for the events
 * found. It answers at once and not with a promise: after a change, the new rows are
 * then drawn together with the subjects, which `useLiveQuery` reads in the same task.
 */
export const readCalendarWindow = ({
  chunks,
}: Parameters<CalendarWindowReader>[0]): CalendarWindowRead => {
  const runRows = contiguousRuns(chunks).map(readRun)
  const syncedTimedRows = runRows.flatMap((rows) => rows.syncedTimedRows)
  const syncedDateOnlyRows = runRows.flatMap((rows) => rows.syncedDateOnlyRows)
  const personalRows = uniqueByUid(runRows.flatMap((rows) => rows.personalRows))
  const synced = decodeSyncedEventRows(
    uniqueByUid([...syncedTimedRows, ...syncedDateOnlyRows]),
  )
  const personal = decodePersonalEventRows(personalRows)
  const events = [...synced.accepted, ...personal.accepted]
  const progress = readChecklistProgress(
    events.map(({ identity }) => eventKey(identity)),
  )

  const reads = new Map<ChunkStart, ChunkRead>()
  for (const chunk of chunks) {
    const chunkEvents = events.filter((event) =>
      intersectsRange(event, {
        ...chunk,
        civilFromDay: epochDayKey(chunk.start),
        civilToDay: epochDayKey(chunk.start + CHUNK_DAYS),
      }),
    )
    const checklist = new Map<string, ChecklistProgress>()
    for (const event of chunkEvents) {
      const key = eventKey(event.identity)
      const entry = progress.get(key)
      if (entry !== undefined) checklist.set(key, entry)
    }
    reads.set(chunk.start, {
      events: Object.freeze(chunkEvents),
      checklist,
    })
  }
  const visibleCalendarIds = new Set<string>()
  for (const calendar of readUserCalendars()) {
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  const read: CalendarWindowRead = {
    chunks: reads,
    visibleCalendarIds,
    rejectedCounts: addCounts(synced.rejectedCounts, personal.rejectedCounts),
  }
  return read
}

/**
 * Targeted checklist-progress read for resident chunks after a checklist-only
 * write, avoiding a full calendar-event range scan and decode.
 */
export function readCalendarWindowChecklists(
  eventKeys: readonly string[],
): ChecklistProgressMap {
  return readChecklistProgress(eventKeys)
}
