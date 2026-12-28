import {
  calendarEvents,
  classColumns,
  preferredClass,
  db,
  useLiveQuery,
} from "@/db"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  encodeExamOverrides,
  parseExamOverrides,
  useExamOverrides,
} from "@/features/calendar/data"
import { useTasks } from "@/features/event-checklists/data"
import {
  encodeHiddenEvents,
  parseHiddenEvents,
  useHiddenEvents,
} from "@/features/hidden-events/data"
import { usePersonalEventRows } from "@/features/personal-events/data"
import { useSubjectOverrideSnapshot } from "@/features/subject-customization/data"

import { buildSearchDocuments, type SearchDocument } from "./documents"

export interface SearchIndex {
  documents: readonly SearchDocument[]
  /** Every source table has been read once. */
  ready: boolean
  error: Error | undefined
}

/**
 * The offline search index: every synced and personal event, its checklist,
 * the hidden-event set, calendar visibility and the subject overrides (custom
 * name, emoji, color, note), decoded and folded once per data change. An event that
 * repeats is there once, at its next date after `now`, and at each date that holds tasks,
 * for these tasks only. Whole-table reads are deliberate
 * and bounded by one student's timetable; they are mounted only while the search screen
 * is (storage.md → whole-table consumers). Each keystroke then searches the folded index
 * in memory, with no SQL on the typing path.
 */
export function useSearchIndex(now: Date): SearchIndex {
  const synced = useLiveQuery(
    db.select(classColumns).from(calendarEvents).where(preferredClass),
  )
  const personal = usePersonalEventRows(now)
  const tasks = useTasks()
  // The hidden set is re-parsed on every render; its encoded form is the
  // stable value the index depends on.
  const hiddenKey = encodeHiddenEvents(useHiddenEvents())
  const examOverridesKey = encodeExamOverrides(useExamOverrides())
  const calendars = useUserCalendarsSnapshot()
  // Renamed subjects are searched and shown as the calendar shows them. The
  // map is derived from the subject_overrides live rows, so its identity only
  // changes when the signature does.
  const subjects = useSubjectOverrideSnapshot()
  // Value keys, so a re-render that rebuilds the calendars array or re-parses
  // the hidden set without changing them does not refold the whole index.
  const visibleKey = calendars.calendars
    .flatMap((calendar) => (calendar.visible ? [calendar.id] : []))
    .sort()
    .join("\n")

  // The React Compiler memoizes this build on its inputs: the live rows (state
  // identities), the two value keys above and the override map.
  const documents = buildSearchDocuments({
    syncedRows: synced.data,
    personalRows: personal.rows,
    taskRows: personal.taskRows,
    tasksByDate: tasks.byDate,
    hidden: parseHiddenEvents(hiddenKey),
    visibleCalendarIds: new Set(
      visibleKey.length > 0 ? visibleKey.split("\n") : [],
    ),
    subjects: subjects.map,
    examOverrides: parseExamOverrides(examOverridesKey),
  })

  return {
    documents,
    ready:
      synced.updatedAt !== undefined &&
      personal.ready &&
      tasks.ready &&
      calendars.ready &&
      // Not ready until the overrides are read, so a renamed subject never
      // flashes its feed title and color first.
      subjects.ready,
    error:
      synced.error ??
      personal.error ??
      tasks.error ??
      calendars.error ??
      subjects.error,
  }
}
