import { findAll as findAllUserCalendars } from "@/features/calendar-sources/data"
import {
  type ChecklistProgress,
  readChecklistProgress,
} from "@/features/event-checklists"
import { selectPersonalEventRowsInRange } from "@/features/personal-events"

import type {
  CalendarWindowRead,
  CalendarWindowReader,
  ChunkRead,
} from "./calendar-window-store"
import { epochDayKey } from "./epoch-day"
import {
  CALENDAR_EVENT_REJECTION_REASONS,
  type CalendarEventRejectionCounts,
  decodePersonalEventRows,
  decodeSyncedEventRows,
} from "./event-decoder"
import { intersectsRange } from "./events"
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

interface RunRows {
  syncedTimedRows: Awaited<ReturnType<typeof selectSyncedTimedRowsInRange>>
  syncedDateOnlyRows: Awaited<
    ReturnType<typeof selectSyncedDateOnlyRowsInRange>
  >
  personalRows: Awaited<ReturnType<typeof selectPersonalEventRowsInRange>>
}

// One range scan per table over a contiguous run. Timed rows are read by
// instant (an overnight event starting before a chunk still reaches it);
// date-only rows by floating civil day, for the all-day lane.
async function readRun(run: readonly ChunkRange[]): Promise<RunRows> {
  const first = run[0]!
  const last = run.at(-1)!
  const range = { from: first.from, to: last.to }
  const [syncedTimedRows, syncedDateOnlyRows, personalRows] = await Promise.all(
    [
      selectSyncedTimedRowsInRange(range),
      selectSyncedDateOnlyRowsInRange({
        fromDay: epochDayKey(first.start),
        toDay: epochDayKey(last.start + CHUNK_DAYS),
      }),
      selectPersonalEventRowsInRange(range),
    ],
  )
  return { syncedTimedRows, syncedDateOnlyRows, personalRows }
}

// An event spanning the gap between two runs is returned by both scans: keep
// one row per uid (each table's primary key). Keyed on the TRIMMED uid — the
// decoder trims it into the event id, so " a " and "a" would otherwise render
// as two events with one id and crash the overlap layout. A blank uid is left
// for the decoder to reject as an invalid identity.
function uniqueByUid<Row extends { uid: string }>(rows: readonly Row[]): Row[] {
  const byUid = new Map<string, Row>()
  const blank: Row[] = []
  for (const row of rows) {
    const uid = typeof row.uid === "string" ? row.uid.trim() : ""
    if (uid.length === 0) blank.push(row)
    else if (!byUid.has(uid)) byUid.set(uid, row)
  }
  return [...byUid.values(), ...blank]
}

/**
 * One batched read for every requested chunk: a single range scan per table
 * over each contiguous run of chunks, then one checklist read for the events
 * found.
 */
export const readCalendarWindow: CalendarWindowReader = async ({ chunks }) => {
  const [runRows, calendars] = await Promise.all([
    Promise.all(contiguousRuns(chunks).map(readRun)),
    findAllUserCalendars(),
  ])
  const syncedTimedRows = runRows.flatMap((rows) => rows.syncedTimedRows)
  const syncedDateOnlyRows = runRows.flatMap((rows) => rows.syncedDateOnlyRows)
  const personalRows = uniqueByUid(runRows.flatMap((rows) => rows.personalRows))
  const synced = decodeSyncedEventRows(
    uniqueByUid([...syncedTimedRows, ...syncedDateOnlyRows]),
  )
  const personal = decodePersonalEventRows(personalRows)
  const events = [...synced.accepted, ...personal.accepted]
  const progress = await readChecklistProgress(
    events.map((event) => event.identity.uid),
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
      const entry = progress.get(event.identity.uid)
      if (entry !== undefined) checklist.set(event.identity.uid, entry)
    }
    reads.set(chunk.start, {
      events: Object.freeze(chunkEvents),
      checklist,
    })
  }
  const visibleCalendarIds = new Set<string>()
  for (const calendar of calendars) {
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  const read: CalendarWindowRead = {
    chunks: reads,
    visibleCalendarIds,
    rejectedCounts: addCounts(synced.rejectedCounts, personal.rejectedCounts),
  }
  return read
}
