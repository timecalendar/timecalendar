import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import type { SubjectRule } from "../business/subjectOverrides"
import type { SavedCalendar, WorkspaceState } from "../types"
import type {
  CalendarRow,
  ClassMarkRow,
  SubjectRow,
  TimetableRow,
} from "./workspaceRows"

// What the screens read, computed from the rows.

export const toSavedCalendars = (
  rows: readonly CalendarRow[],
): SavedCalendar[] =>
  [...rows]
    .sort((a, b) => a.position - b.position)
    .map(({ position: _, schoolId, schoolName, ...calendar }) => ({
      ...calendar,
      ...(schoolId ? { schoolId } : {}),
      ...(schoolName ? { schoolName } : {}),
    }))

const toSubjectRule = (row: SubjectRow): SubjectRule | null => {
  const rule = {
    ...(row.title ? { customTitle: row.title } : {}),
    ...(row.color ? { customColor: row.color } : {}),
    ...(row.emoji ? { emoji: row.emoji } : {}),
    ...(row.note ? { note: row.note } : {}),
  }
  return Object.keys(rule).length > 0
    ? { rawTitle: row.rawTitle ?? row.key, ...rule }
    : null
}

export const toSubjectRules = (
  rows: readonly SubjectRow[],
): Record<string, SubjectRule> =>
  Object.fromEntries(
    rows.flatMap((row) => {
      const rule = toSubjectRule(row)
      return rule ? [[row.key, rule]] : []
    }),
  )

export const toExamOverrides = (
  subjects: readonly SubjectRow[],
  marks: readonly ClassMarkRow[],
): ExamOverridesSet => ({
  // Compared with ids that are trimmed too, whatever version saved the mark.
  forcedUids: marks.filter((m) => m.exam === "forced").map((m) => m.uid.trim()),
  dismissedUids: marks
    .filter((m) => m.exam === "dismissed")
    .map((m) => m.uid.trim()),
  forcedSubjects: subjects.filter((s) => s.exam === "forced").map((s) => s.key),
  dismissedSubjects: subjects
    .filter((s) => s.exam === "dismissed")
    .map((s) => s.key),
})

/** The clock of the device moved back since: such a date proves nothing. */
export const isInFuture = (date: string) => date > new Date().toISOString()

/** Whether a refresh of `date` is as recent as one of `other`. */
export const isLater = (date: string, other: string) =>
  isInFuture(date) === isInFuture(other) ? date >= other : isInFuture(other)

export type EventCache = WorkspaceState["eventCache"]

/**
 * The timetables to show: the saved ones, and those this tab still holds. A
 * full storage drops the saved copy, which must not empty an open page. The
 * latest one wins, and one dated in the future only wins over another.
 */
export function mergeTimetables(
  rows: readonly TimetableRow[],
  held: EventCache,
  calendars: readonly SavedCalendar[],
): EventCache {
  const cache: EventCache = {}
  for (const { token } of calendars) {
    const entry = held[token]
    if (entry) cache[token] = entry
  }
  for (const { token, events, syncedAt } of rows) {
    const entry = cache[token]
    if (entry && isLater(entry.syncedAt, syncedAt)) continue
    cache[token] = { events, syncedAt }
  }
  return cache
}
