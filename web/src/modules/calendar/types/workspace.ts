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

/** The student's workspace, as the screens read it. */
export type WorkspaceState = {
  calendars: SavedCalendar[]
  preferences: WorkspacePreferences
  /** The last synced events of each calendar, by token. */
  eventCache: Record<string, CachedCalendarEvents>
  /** The student's changes to a subject, by subject key. */
  subjects: Record<string, SubjectRule>
  /** The student's exam marks, on one class or a whole subject. */
  examOverrides: ExamOverridesSet
}

export type NewCalendarInput = {
  token: string
  name: string
  schoolId?: string | null
  schoolName?: string | null
  color?: string
}
