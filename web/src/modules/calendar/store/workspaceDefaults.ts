import type {
  SavedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import { EMPTY_EXAM_OVERRIDES } from "@timecalendar/client-core/exams"

export const MAX_CALENDARS = 30

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  view: "workWeek",
  sidebarOpen: true,
}

export const EMPTY_WORKSPACE: WorkspaceState = Object.freeze({
  calendars: [],
  preferences: DEFAULT_PREFERENCES,
  eventCache: {},
  subjects: {},
  classMarks: [],
  hiddenSubjects: [],
  examOverrides: EMPTY_EXAM_OVERRIDES,
}) as WorkspaceState

/** Calendar colours offered in the picker and assigned in turn. */
export const CALENDAR_COLORS = [
  "#E91E63",
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#06B6D4",
  "#EF4444",
  "#84CC16",
] as const

export const DEFAULT_CALENDAR_NAME = "Mon emploi du temps"

/** The first palette colour no saved calendar uses yet. */
export function pickCalendarColor(
  calendars: readonly Pick<SavedCalendar, "color">[],
) {
  const used = new Set(calendars.map((calendar) => calendar.color))
  return (
    CALENDAR_COLORS.find((color) => !used.has(color)) ??
    CALENDAR_COLORS[calendars.length % CALENDAR_COLORS.length]!
  )
}

export const isCalendarLimitReached = (
  state: Pick<WorkspaceState, "calendars">,
) => state.calendars.length >= MAX_CALENDARS
