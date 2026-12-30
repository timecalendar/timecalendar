import {
  calendarEvents,
  type CalendarClassRow,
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
import {
  type PersonalEventRow,
  usePersonalEventRows,
} from "@/features/personal-events/data"
import {
  type SubjectOverrideMap,
  useSubjectOverrideSnapshot,
} from "@/features/subject-customization/data"

import {
  buildSearchDocuments,
  type SearchDocument,
  type SearchSources,
} from "./documents"

export interface SearchIndex {
  documents: readonly SearchDocument[]
  /** Every source table has been read once. */
  ready: boolean
  error: Error | undefined
}

const INDEX_CLOCK_BUCKET_MS = 60_000

let cachedMinute = Number.NaN
let cachedMinuteDate = new Date(0)

function minuteDate(minute: number): Date {
  if (minute !== cachedMinute) {
    cachedMinute = minute
    cachedMinuteDate = new Date(minute * INDEX_CLOCK_BUCKET_MS)
  }
  return cachedMinuteDate
}

function encodeSubjects(subjects: SubjectOverrideMap): string {
  if (subjects.size === 0) return ""
  const entries: unknown[] = []
  for (const [key, value] of subjects) {
    entries.push([
      key,
      value.normalizedKey,
      value.rawTitle,
      value.customTitle,
      value.customColor,
      value.emoji,
      value.note,
      value.updatedAt.getTime(),
    ])
  }
  return JSON.stringify(entries)
}

function encodePersonalRows(
  rows: readonly PersonalEventRow[],
  taskRows: readonly PersonalEventRow[],
): string {
  if (rows.length === 0 && taskRows.length === 0) return ""
  return JSON.stringify([rows, taskRows])
}

interface CachedIndexBuild {
  syncedRows: readonly CalendarClassRow[]
  tasksByDate: SearchSources["tasksByDate"]
  personalKey: string
  hiddenKey: string
  visibleKey: string
  subjectsKey: string
  examOverridesKey: string
  documents: readonly SearchDocument[]
}

let lastIndexBuild: CachedIndexBuild | undefined

function getSearchDocuments(input: {
  syncedRows: readonly CalendarClassRow[]
  personalRows: readonly PersonalEventRow[]
  taskRows: readonly PersonalEventRow[]
  personalKey: string
  tasksByDate: SearchSources["tasksByDate"]
  hiddenKey: string
  visibleKey: string
  subjects: SubjectOverrideMap
  subjectsKey: string
  examOverridesKey: string
}): readonly SearchDocument[] {
  if (
    lastIndexBuild !== undefined &&
    lastIndexBuild.syncedRows === input.syncedRows &&
    lastIndexBuild.tasksByDate === input.tasksByDate &&
    lastIndexBuild.personalKey === input.personalKey &&
    lastIndexBuild.hiddenKey === input.hiddenKey &&
    lastIndexBuild.visibleKey === input.visibleKey &&
    lastIndexBuild.subjectsKey === input.subjectsKey &&
    lastIndexBuild.examOverridesKey === input.examOverridesKey
  ) {
    return lastIndexBuild.documents
  }
  const documents = buildSearchDocuments({
    syncedRows: input.syncedRows,
    personalRows: input.personalRows,
    taskRows: input.taskRows,
    tasksByDate: input.tasksByDate,
    hidden: parseHiddenEvents(input.hiddenKey),
    visibleCalendarIds: new Set(
      input.visibleKey.length > 0 ? input.visibleKey.split("\n") : [],
    ),
    subjects: input.subjects,
    examOverrides: parseExamOverrides(input.examOverridesKey),
  })
  lastIndexBuild = {
    syncedRows: input.syncedRows,
    tasksByDate: input.tasksByDate,
    personalKey: input.personalKey,
    hiddenKey: input.hiddenKey,
    visibleKey: input.visibleKey,
    subjectsKey: input.subjectsKey,
    examOverridesKey: input.examOverridesKey,
    documents,
  }
  return documents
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
  // Quantize the clock for personal-series next-occurrence resolution so
  // sub-minute clock churn (e.g. typing) never invalidates the whole index.
  const personalNow = minuteDate(
    Math.floor(now.getTime() / INDEX_CLOCK_BUCKET_MS),
  )
  const personal = usePersonalEventRows(personalNow)
  const tasks = useTasks()
  // The hidden set is re-parsed on every render; its encoded form is the
  // stable value the index depends on.
  const hiddenKey = encodeHiddenEvents(useHiddenEvents())
  const examOverridesKey = encodeExamOverrides(useExamOverrides())
  const calendars = useUserCalendarsSnapshot()
  // Renamed subjects are searched and shown as the calendar shows them. Encode
  // into a value key so a freshly constructed Map on re-render never rebuilds
  // the whole index when overrides did not change.
  const subjects = useSubjectOverrideSnapshot()
  const subjectsKey = encodeSubjects(subjects.map)
  // Value keys, so a re-render that rebuilds the calendars array or re-parses
  // the hidden set or repeating personal rows without changing their content
  // does not refold the whole index.
  const visibleKey = calendars.calendars
    .flatMap((calendar) => (calendar.visible ? [calendar.id] : []))
    .sort()
    .join("\n")
  const personalKey = encodePersonalRows(personal.rows, personal.taskRows)

  const documents = getSearchDocuments({
    syncedRows: synced.data,
    personalRows: personal.rows,
    taskRows: personal.taskRows,
    personalKey,
    tasksByDate: tasks.byDate,
    hiddenKey,
    visibleKey,
    subjects: subjects.map,
    subjectsKey,
    examOverridesKey,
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
