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
import { CHUNK_DAYS, type ChunkStart } from "./window-chunks"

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

/**
 * One batched read for every requested chunk: a single range scan per table
 * over the union of the chunks, then one checklist read for the events found.
 * Timed rows are read by instant (an overnight event starting before a chunk
 * still reaches it); date-only rows by floating civil day, for the all-day lane.
 */
export const readCalendarWindow: CalendarWindowReader = async ({ chunks }) => {
  const from = new Date(
    Math.min(...chunks.map((chunk) => chunk.from.getTime())),
  )
  const to = new Date(Math.max(...chunks.map((chunk) => chunk.to.getTime())))
  const fromDay = epochDayKey(Math.min(...chunks.map((chunk) => chunk.start)))
  const toDay = epochDayKey(
    Math.max(...chunks.map((chunk) => chunk.start)) + CHUNK_DAYS,
  )
  const [syncedTimedRows, syncedDateOnlyRows, personalRows, calendars] =
    await Promise.all([
      selectSyncedTimedRowsInRange({ from, to }),
      selectSyncedDateOnlyRowsInRange({ fromDay, toDay }),
      selectPersonalEventRowsInRange({ from, to }),
      findAllUserCalendars(),
    ])
  const synced = decodeSyncedEventRows([
    ...syncedTimedRows,
    ...syncedDateOnlyRows,
  ])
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
