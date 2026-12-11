import {
  calendarEvents,
  checklistItems,
  db,
  personalEvents,
  useLiveQuery,
} from "@/db"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  encodeHiddenEvents,
  parseHiddenEvents,
  useHiddenEvents,
} from "@/features/hidden-events/data"

import { buildSearchDocuments, type SearchDocument } from "./documents"

export interface SearchIndex {
  documents: readonly SearchDocument[]
  /** Every source table has been read once. */
  ready: boolean
  error: Error | undefined
}

/**
 * The offline search index: every synced and personal event, its checklist,
 * the hidden-event set and calendar visibility, decoded and folded once per
 * data change. Whole-table reads are deliberate and bounded by one student's
 * timetable; they are mounted only while the search screen is (storage.md →
 * whole-table consumers). Each keystroke then searches the folded index in
 * memory, with no SQL on the typing path.
 */
export function useSearchIndex(): SearchIndex {
  const synced = useLiveQuery(db.select().from(calendarEvents))
  const personal = useLiveQuery(db.select().from(personalEvents))
  const checklist = useLiveQuery(
    db
      .select({
        eventUid: checklistItems.eventUid,
        content: checklistItems.content,
        isChecked: checklistItems.isChecked,
        order: checklistItems.order,
      })
      .from(checklistItems),
  )
  // The hidden set is re-parsed on every render; its encoded form is the
  // stable value the index depends on.
  const hiddenKey = encodeHiddenEvents(useHiddenEvents())
  const calendars = useUserCalendarsSnapshot()
  // Value keys, so a re-render that rebuilds the calendars array or re-parses
  // the hidden set without changing them does not refold the whole index.
  const visibleKey = calendars.calendars
    .flatMap((calendar) => (calendar.visible ? [calendar.id] : []))
    .sort()
    .join("\n")

  // The React Compiler memoizes this build on its inputs: the live rows (state
  // identities) and the two value keys above.
  const documents = buildSearchDocuments({
    syncedRows: synced.data,
    personalRows: personal.data,
    checklistRows: checklist.data,
    hidden: parseHiddenEvents(hiddenKey),
    visibleCalendarIds: new Set(
      visibleKey.length > 0 ? visibleKey.split("\n") : [],
    ),
  })

  return {
    documents,
    ready:
      synced.updatedAt !== undefined &&
      personal.updatedAt !== undefined &&
      checklist.updatedAt !== undefined &&
      calendars.ready,
    error: synced.error ?? personal.error ?? checklist.error,
  }
}
