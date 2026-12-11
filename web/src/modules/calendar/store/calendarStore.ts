import {
  CALENDAR_VIEW_MODES,
  type CalendarEventData,
  type CalendarViewMode,
  type SavedCalendar,
  type SyncedCalendar,
  type WorkspaceEvent,
} from "../types"
import {
  parseCalendarEvent,
  parseInstant,
  sanitizeHexColor,
} from "../data/parseSyncedCalendars"

// The student's workspace lives in this browser only: saved calendars, view
// preferences and the last events of every calendar, so the page paints from
// the cache at once while a sync refreshes it in the background. Reducers are
// pure; `createWorkspaceStore` persists their results to localStorage and
// recovers from a missing, blocked or corrupted entry with an empty workspace.

export const WORKSPACE_STORAGE_KEY = "tc_web_workspace_v1"
export const DEMO_TOKEN = "demo"
export const MAX_CALENDARS = 12

export type WorkspacePreferences = {
  view: CalendarViewMode
  sidebarOpen: boolean
}

export type CachedCalendarEvents = {
  events: CalendarEventData[]
  syncedAt: string
}

export type WorkspaceState = {
  calendars: SavedCalendar[]
  preferences: WorkspacePreferences
  /** The last synced events of each calendar, by token. */
  eventCache: Record<string, CachedCalendarEvents>
}

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  view: "workWeek",
  sidebarOpen: true,
}

export const EMPTY_WORKSPACE: WorkspaceState = Object.freeze({
  calendars: [],
  preferences: DEFAULT_PREFERENCES,
  eventCache: {},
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

// ── Token extraction ─────────────────────────────────────────────────────────

const TOKEN_RE = /^[A-Za-z0-9_-]{6,128}$/
const SHARE_PATH_RE = /(?:^|\/)c\/([A-Za-z0-9_-]{6,128})\/?$/

/**
 * The calendar token of a share link (`https://…/c/<token>`, `/c/<token>`) or
 * of a raw token; null for anything else.
 */
export function extractCalendarToken(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  if (TOKEN_RE.test(value)) return value
  let path = value
  try {
    path = new URL(value).pathname
  } catch {
    // Not absolute: a path such as `/c/<token>` or `timecalendar.app/c/<token>`.
    path = value.split(/[?#]/)[0] ?? ""
  }
  return SHARE_PATH_RE.exec(path)?.[1] ?? null
}

export const isValidCalendarToken = (token: string) => TOKEN_RE.test(token)

// ── Reducers ─────────────────────────────────────────────────────────────────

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

export type NewCalendarInput = {
  token: string
  name: string
  schoolId?: string | null
  schoolName?: string | null
  color?: string
  isDemo?: boolean
}

/** Number of synced (non-demo) calendars currently saved. */
export const countRemoteCalendars = (calendars: readonly SavedCalendar[]) =>
  calendars.filter((calendar) => !calendar.isDemo).length

export const isCalendarLimitReached = (state: WorkspaceState) =>
  countRemoteCalendars(state.calendars) >= MAX_CALENDARS

/**
 * Adds a calendar, or shows the existing one when the token is already saved.
 * Throws if adding a new remote calendar would exceed `MAX_CALENDARS`.
 * Returns the new state and the calendar to focus.
 */
export function addCalendar(
  state: WorkspaceState,
  input: NewCalendarInput,
): { state: WorkspaceState; calendar: SavedCalendar } {
  const isDemo = input.isDemo === true || input.token === DEMO_TOKEN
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
  if (!isDemo && countRemoteCalendars(state.calendars) >= MAX_CALENDARS) {
    throw new Error(
      `Limite de ${MAX_CALENDARS} calendriers atteinte. Supprimez-en un pour en ajouter un autre.`,
    )
  }
  const calendar: SavedCalendar = {
    id: newId(),
    token: input.token,
    name: input.name.trim().slice(0, 120) || "Mon emploi du temps",
    color: sanitizeHexColor(input.color, pickCalendarColor(state.calendars)),
    visible: true,
    ...(input.schoolId ? { schoolId: input.schoolId } : {}),
    ...(input.schoolName ? { schoolName: input.schoolName } : {}),
    ...(isDemo ? { isDemo: true } : {}),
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
  const trimmed = name.trim().slice(0, 120)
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

/** Stores the synced events and school metadata; user-chosen names stay. */
export function applySyncResults(
  state: WorkspaceState,
  results: readonly SyncedCalendar[],
  syncedAt: string,
): WorkspaceState {
  if (results.length === 0) return state
  const byToken = new Map(
    results.map((result) => [result.calendar.token, result]),
  )
  const eventCache = { ...state.eventCache }
  for (const result of results) {
    eventCache[result.calendar.token] = { events: result.events, syncedAt }
  }
  return {
    ...state,
    eventCache,
    calendars: state.calendars.map((calendar) => {
      const result = byToken.get(calendar.token)
      if (!result) return calendar
      const { schoolId, schoolName } = result.calendar
      return {
        ...calendar,
        lastSyncedAt: syncedAt,
        ...(schoolId ? { schoolId } : {}),
        ...(schoolName ? { schoolName } : {}),
      }
    }),
  }
}

export const setPreferences = (
  state: WorkspaceState,
  patch: Partial<WorkspacePreferences>,
): WorkspaceState => ({
  ...state,
  preferences: { ...state.preferences, ...patch },
})

// ── Merging ──────────────────────────────────────────────────────────────────

/**
 * The events of every visible calendar, each tagged with its calendar, without
 * duplicates (`${calendarId}:${uid}:${start}`), sorted by start.
 */
export function mergeVisibleEvents(
  calendars: readonly SavedCalendar[],
  eventsFor: (calendar: SavedCalendar) => readonly CalendarEventData[],
): WorkspaceEvent[] {
  const seen = new Set<string>()
  const merged: WorkspaceEvent[] = []
  for (const calendar of calendars) {
    if (!calendar.visible) continue
    for (const event of eventsFor(calendar)) {
      const key = `${calendar.id}:${event.uid}:${event.start}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push({
        ...event,
        key,
        calendarId: calendar.id,
        calendarName: calendar.name,
        calendarColor: calendar.color,
      })
    }
  }
  return merged.sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end) ||
      a.title.localeCompare(b.title),
  )
}

// ── Persistence ──────────────────────────────────────────────────────────────

type UnknownRecord = Record<string, unknown>
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const optionalString = (value: unknown, max = 200) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : undefined

function parseSavedCalendar(raw: unknown): SavedCalendar | null {
  if (!isRecord(raw)) return null
  const id = optionalString(raw.id, 100)
  const token = optionalString(raw.token, 128)
  if (!id || !token) return null
  if (token !== DEMO_TOKEN && !isValidCalendarToken(token)) return null
  const schoolId = optionalString(raw.schoolId, 100)
  const schoolName = optionalString(raw.schoolName)
  const lastSyncedAt = parseInstant(raw.lastSyncedAt)
  const isDemo = token === DEMO_TOKEN
  return {
    id,
    token,
    name: optionalString(raw.name, 120) ?? "Mon emploi du temps",
    color: sanitizeHexColor(raw.color, CALENDAR_COLORS[0]),
    visible: raw.visible !== false,
    ...(schoolId ? { schoolId } : {}),
    ...(schoolName ? { schoolName } : {}),
    ...(isDemo ? { isDemo: true } : {}),
    ...(lastSyncedAt ? { lastSyncedAt } : {}),
  }
}

// Cached events went through the parser before they were stored, but the
// storage is user-editable: they are validated again on the way back.
function parseCachedEvents(raw: unknown): CachedCalendarEvents | null {
  if (!isRecord(raw) || !Array.isArray(raw.events)) return null
  const syncedAt = parseInstant(raw.syncedAt)
  if (!syncedAt) return null
  const events = raw.events
    .map((event) =>
      isRecord(event)
        ? parseCalendarEvent({
            ...event,
            startsAt: event.start,
            endsAt: event.end,
            fields: { canceled: event.canceled },
          })
        : null,
    )
    .filter((event): event is CalendarEventData => event !== null)
  return { events, syncedAt }
}

/** The workspace stored under `WORKSPACE_STORAGE_KEY`; empty when unreadable. */
export function parseWorkspace(raw: string | null): WorkspaceState {
  if (!raw) return EMPTY_WORKSPACE
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return EMPTY_WORKSPACE
  }
  if (!isRecord(data)) return EMPTY_WORKSPACE

  const seenTokens = new Set<string>()
  let remoteCount = 0
  const calendars = (Array.isArray(data.calendars) ? data.calendars : [])
    .map(parseSavedCalendar)
    .filter((calendar): calendar is SavedCalendar => {
      if (!calendar || seenTokens.has(calendar.token)) return false
      if (!calendar.isDemo) {
        if (remoteCount >= MAX_CALENDARS) return false
        remoteCount += 1
      }
      seenTokens.add(calendar.token)
      return true
    })

  const preferences = isRecord(data.preferences) ? data.preferences : {}
  const view = CALENDAR_VIEW_MODES.includes(
    preferences.view as CalendarViewMode,
  )
    ? (preferences.view as CalendarViewMode)
    : DEFAULT_PREFERENCES.view

  const eventCache: Record<string, CachedCalendarEvents> = {}
  if (isRecord(data.eventCache)) {
    for (const [token, entry] of Object.entries(data.eventCache)) {
      if (!seenTokens.has(token)) continue
      const parsed = parseCachedEvents(entry)
      if (parsed) eventCache[token] = parsed
    }
  }

  return {
    calendars,
    preferences: {
      view,
      sidebarOpen:
        typeof preferences.sidebarOpen === "boolean"
          ? preferences.sidebarOpen
          : DEFAULT_PREFERENCES.sidebarOpen,
    },
    eventCache,
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

const browserStorage = (): StorageLike | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    // Storage blocked (privacy settings, sandboxed frame).
    return null
  }
}

function persist(storage: StorageLike | null, state: WorkspaceState) {
  if (!storage) return
  try {
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Over quota: keep the calendars and preferences, drop the event cache.
    try {
      storage.setItem(
        WORKSPACE_STORAGE_KEY,
        JSON.stringify({ ...state, eventCache: {} }),
      )
    } catch {
      // Storage unavailable: the workspace lives in memory for this visit.
    }
  }
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>

/** An external store for `useSyncExternalStore`, persisted to `storage`. */
export function createWorkspaceStore(
  storage: StorageLike | null = browserStorage(),
) {
  const read = () => {
    try {
      return parseWorkspace(storage?.getItem(WORKSPACE_STORAGE_KEY) ?? null)
    } catch {
      return EMPTY_WORKSPACE
    }
  }
  let state = read()
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((listener) => listener())

  const update = (next: WorkspaceState) => {
    if (next === state) return
    state = next
    persist(storage, state)
    emit()
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** Re-reads the storage, e.g. after another tab changed it. */
    reload: () => {
      state = read()
      emit()
    },
    addCalendar: (input: NewCalendarInput) => {
      const result = addCalendar(state, input)
      update(result.state)
      return result.calendar
    },
    renameCalendar: (id: string, name: string) =>
      update(renameCalendar(state, id, name)),
    toggleCalendar: (id: string) => update(toggleCalendar(state, id)),
    recolorCalendar: (id: string, color: string) =>
      update(recolorCalendar(state, id, color)),
    removeCalendar: (id: string) => update(removeCalendar(state, id)),
    applySyncResults: (results: readonly SyncedCalendar[], syncedAt: string) =>
      update(applySyncResults(state, results, syncedAt)),
    setPreferences: (patch: Partial<WorkspacePreferences>) =>
      update(setPreferences(state, patch)),
  }
}
