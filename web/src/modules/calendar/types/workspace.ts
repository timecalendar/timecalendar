import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import type { SubjectRule } from "../business/subjectOverrides"
import type {
  CalendarEventData,
  CalendarViewMode,
  SavedCalendar,
} from "./index"

export type WorkspacePreferences = {
  view: CalendarViewMode
  sidebarOpen: boolean
}

export type CachedCalendarEvents = {
  events: CalendarEventData[]
  syncedAt: string
}

/** The student's workspace, as this browser stores it. */
export type WorkspaceState = {
  calendars: SavedCalendar[]
  preferences: WorkspacePreferences
  /** The last synced events of each calendar, by token. */
  eventCache: Record<string, CachedCalendarEvents>
  /** Local-first subject rules keyed by `normalizeSubjectKey(rawTitle)`. */
  subjects: Record<string, SubjectRule>
  /** Local-first tri-state exam overrides (occurrence and subject scope). */
  examOverrides: ExamOverridesSet
}

export type NewCalendarInput = {
  token: string
  name: string
  schoolId?: string | null
  schoolName?: string | null
  color?: string
}

export type SubjectRulesSnapshot = {
  subjects: Record<string, SubjectRule>
  examOverrides: ExamOverridesSet
}
