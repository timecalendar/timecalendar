import { EMPTY_EXAM_OVERRIDES } from "@timecalendar/client-core/exams"
import {
  sanitizeHexColor,
  STORED_CALENDAR_NAME_MAX_LENGTH,
} from "../data/mappers/calendars"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"

// Pure reducers over the workspace. The Zustand store (`calendarStore.ts`)
// applies them and persists the result; each returns the same state object
// when nothing changes.

export const WORKSPACE_STORAGE_KEY = "tc_web_workspace_v1"
export const MAX_CALENDARS = 12

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  view: "workWeek",
  sidebarOpen: true,
}

export const EMPTY_WORKSPACE: WorkspaceState = Object.freeze({
  calendars: [],
  preferences: DEFAULT_PREFERENCES,
  eventCache: {},
  subjects: {},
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

const newId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `cal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** The first palette colour no saved calendar uses yet. */
export function pickCalendarColor(calendars: readonly SavedCalendar[]) {
  const used = new Set(calendars.map((calendar) => calendar.color))
  return (
    CALENDAR_COLORS.find((color) => !used.has(color)) ??
    CALENDAR_COLORS[calendars.length % CALENDAR_COLORS.length]!
  )
}

/** Number of synced calendars currently saved. */
export const countRemoteCalendars = (calendars: readonly SavedCalendar[]) =>
  calendars.length

export const isCalendarLimitReached = (
  state: Pick<WorkspaceState, "calendars">,
) => countRemoteCalendars(state.calendars) >= MAX_CALENDARS

/**
 * Adds a calendar, or shows the existing one when the token is already saved.
 * Throws if adding a new remote calendar would exceed `MAX_CALENDARS`.
 * Returns the new state and the calendar to focus.
 */
export function addCalendar(
  state: WorkspaceState,
  input: NewCalendarInput,
): { state: WorkspaceState; calendar: SavedCalendar } {
  const existing = state.calendars.find((c) => c.token === input.token)
  if (existing) {
    const calendar = { ...existing, visible: true }
    return {
      state: {
        ...state,
        calendars: state.calendars.map((c) =>
          c.id === existing.id ? calendar : c,
        ),
      },
      calendar,
    }
  }
  if (countRemoteCalendars(state.calendars) >= MAX_CALENDARS) {
    throw new Error(
      `Limite de ${MAX_CALENDARS} calendriers atteinte. Supprimez-en un pour en ajouter un autre.`,
    )
  }
  const calendar: SavedCalendar = {
    id: newId(),
    token: input.token,
    name:
      input.name.trim().slice(0, STORED_CALENDAR_NAME_MAX_LENGTH) ||
      DEFAULT_CALENDAR_NAME,
    color: sanitizeHexColor(input.color, pickCalendarColor(state.calendars)),
    visible: true,
    ...(input.schoolId ? { schoolId: input.schoolId } : {}),
    ...(input.schoolName ? { schoolName: input.schoolName } : {}),
  }
  return {
    state: { ...state, calendars: [...state.calendars, calendar] },
    calendar,
  }
}

const updateCalendar = (
  state: WorkspaceState,
  id: string,
  update: (calendar: SavedCalendar) => SavedCalendar,
): WorkspaceState => ({
  ...state,
  calendars: state.calendars.map((calendar) =>
    calendar.id === id ? update(calendar) : calendar,
  ),
})

export const renameCalendar = (
  state: WorkspaceState,
  id: string,
  name: string,
): WorkspaceState => {
  const trimmed = name.trim().slice(0, STORED_CALENDAR_NAME_MAX_LENGTH)
  if (!trimmed) return state
  return updateCalendar(state, id, (calendar) => ({
    ...calendar,
    name: trimmed,
  }))
}

export const toggleCalendar = (
  state: WorkspaceState,
  id: string,
): WorkspaceState =>
  updateCalendar(state, id, (calendar) => ({
    ...calendar,
    visible: !calendar.visible,
  }))

export const recolorCalendar = (
  state: WorkspaceState,
  id: string,
  color: string,
): WorkspaceState =>
  updateCalendar(state, id, (calendar) => ({
    ...calendar,
    color: sanitizeHexColor(color, calendar.color),
  }))

/** Removes a calendar and its cached events. */
export function removeCalendar(
  state: WorkspaceState,
  id: string,
): WorkspaceState {
  const removed = state.calendars.find((calendar) => calendar.id === id)
  if (!removed) return state
  const calendars = state.calendars.filter((calendar) => calendar.id !== id)
  const eventCache = { ...state.eventCache }
  delete eventCache[removed.token]
  return { ...state, calendars, eventCache }
}

const isOlderSnapshot = (
  incomingSyncedAt: string,
  currentSyncedAt: string | undefined,
): boolean => {
  if (!currentSyncedAt) return false
  const incoming = Date.parse(incomingSyncedAt)
  const current = Date.parse(currentSyncedAt)
  return (
    Number.isFinite(incoming) && Number.isFinite(current) && incoming < current
  )
}

/**
 * Stores the synced events, name and school metadata; a blank server name
 * converges to `DEFAULT_CALENDAR_NAME` (matching Mobile's `effectiveCalendarName`),
 * and snapshots older than the last applied sync are ignored.
 */
export function applySyncResults(
  state: WorkspaceState,
  results: readonly SyncedCalendar[],
  syncedAt: string,
): WorkspaceState {
  if (results.length === 0) return state
  const byToken = new Map(
    results.map((result) => [result.calendar.token, result]),
  )
  let changed = false
  const eventCache = { ...state.eventCache }
  for (const result of results) {
    const { token } = result.calendar
    if (isOlderSnapshot(syncedAt, state.eventCache[token]?.syncedAt)) continue
    eventCache[token] = { events: result.events, syncedAt }
    changed = true
  }
  const calendars = state.calendars.map((calendar) => {
    const result = byToken.get(calendar.token)
    if (!result || isOlderSnapshot(syncedAt, calendar.lastSyncedAt))
      return calendar
    changed = true
    const { schoolId, schoolName } = result.calendar
    const syncedName =
      result.calendar.name.trim().slice(0, STORED_CALENDAR_NAME_MAX_LENGTH) ||
      DEFAULT_CALENDAR_NAME
    return {
      ...calendar,
      name: syncedName,
      lastSyncedAt: syncedAt,
      ...(schoolId ? { schoolId } : {}),
      ...(schoolName ? { schoolName } : {}),
    }
  })
  return changed ? { ...state, eventCache, calendars } : state
}

export const setPreferences = (
  state: WorkspaceState,
  patch: Partial<WorkspacePreferences>,
): WorkspaceState => ({
  ...state,
  preferences: { ...state.preferences, ...patch },
})
