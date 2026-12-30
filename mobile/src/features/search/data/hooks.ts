import { useMemo } from "react"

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
import {
  type PersonalEventRow,
  usePersonalEventRows,
} from "@/features/personal-events/data"
import {
  type SubjectOverrideMap,
  useSubjectOverrideSnapshot,
} from "@/features/subject-customization/data"

import { buildSearchDocuments, type SearchDocument } from "./documents"

export interface SearchIndex {
  documents: readonly SearchDocument[]
  /** Every source table has been read once. */
  ready: boolean
  error: Error | undefined
}

const INDEX_CLOCK_BUCKET_MS = 60_000

interface SerializedSubjectOverride {
  normalizedKey: string
  rawTitle: string
  customTitle: string | undefined
  customColor: string | undefined
  emoji: string | undefined
  note: string | undefined
  updatedAt: number
}

function encodeSubjects(subjects: SubjectOverrideMap): string {
  if (subjects.size === 0) return ""
  const entries: [string, SerializedSubjectOverride][] = []
  for (const [key, value] of subjects) {
    entries.push([
      key,
      {
        normalizedKey: value.normalizedKey,
        rawTitle: value.rawTitle,
        customTitle: value.customTitle,
        customColor: value.customColor,
        emoji: value.emoji,
        note: value.note,
        updatedAt: value.updatedAt.getTime(),
      },
    ])
  }
  return JSON.stringify(entries)
}

function parseSubjects(encoded: string): SubjectOverrideMap {
  if (encoded.length === 0) return new Map()
  const entries = JSON.parse(encoded) as [string, SerializedSubjectOverride][]
  return new Map(
    entries.map(([key, value]) => [
      key,
      { ...value, updatedAt: new Date(value.updatedAt) },
    ]),
  )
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
  const indexMinute = Math.floor(now.getTime() / INDEX_CLOCK_BUCKET_MS)
  const personalNow = useMemo(
    () => new Date(indexMinute * INDEX_CLOCK_BUCKET_MS),
    [indexMinute],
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
  const personalKey = useMemo(
    () => JSON.stringify([personal.rows, personal.taskRows]),
    [personal.rows, personal.taskRows],
  )

  const documents = useMemo(() => {
    const [personalRows, taskRows] = JSON.parse(personalKey) as [
      PersonalEventRow[],
      PersonalEventRow[],
    ]
    return buildSearchDocuments({
      syncedRows: synced.data,
      personalRows,
      taskRows,
      tasksByDate: tasks.byDate,
      hidden: parseHiddenEvents(hiddenKey),
      visibleCalendarIds: new Set(
        visibleKey.length > 0 ? visibleKey.split("\n") : [],
      ),
      subjects: parseSubjects(subjectsKey),
      examOverrides: parseExamOverrides(examOverridesKey),
    })
  }, [
    synced.data,
    personalKey,
    tasks.byDate,
    hiddenKey,
    visibleKey,
    subjectsKey,
    examOverridesKey,
  ])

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
