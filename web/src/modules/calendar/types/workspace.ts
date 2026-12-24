import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { SubjectRule } from "../business/subjectOverrides"
import type { ClassMarkRow } from "../store/workspaceRows"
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
  /** The student's exam marks on a whole subject, or on an id alone. */
  examOverrides: ExamOverridesSet
  /** What the student marked on one class, hidden or exam. */
  classMarks: ClassMarkRow[]
  /** The subjects whose classes are all hidden. */
  hiddenSubjects: HiddenSubject[]
}

export type HiddenSubject = { key: SubjectKey; rawTitle: string }

export type NewCalendarInput = {
  token: string
  name: string
  schoolId?: string | null
  schoolName?: string | null
  color?: string
}
