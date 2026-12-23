import type { PersistStorage, StorageValue } from "zustand/middleware"
import {
  EMPTY_EXAM_OVERRIDES,
  type ExamOverridesSet,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { isValidCalendarToken } from "../business/calendarToken"
import {
  buildSubjectRule,
  type SubjectRule,
} from "../business/subjectOverrides"
import {
  parseCalendarEvent,
  parseInstant,
  sanitizeHexColor,
  STORED_CALENDAR_NAME_MAX_LENGTH,
} from "../data/mappers/calendars"
import {
  CALENDAR_VIEW_MODES,
  type CachedCalendarEvents,
  type CalendarEventData,
  type CalendarViewMode,
  type SavedCalendar,
  type WorkspacePreferences,
  type WorkspaceState,
} from "../types"
import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_NAME,
  DEFAULT_PREFERENCES,
  EMPTY_WORKSPACE,
  MAX_CALENDARS,
} from "./workspaceReducers"

// The workspace lives in this browser only. What localStorage holds is
// user-editable, so every entry is validated on the way back; a missing,
// blocked or corrupted entry yields an empty workspace. The stored JSON keeps
// the shape it always had (no Zustand envelope), so existing workspaces load
// as they are.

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
  if (!isValidCalendarToken(token)) return null
  const schoolId = optionalString(raw.schoolId, 100)
  const schoolName = optionalString(raw.schoolName)
  const lastSyncedAt = parseInstant(raw.lastSyncedAt)
  return {
    id,
    token,
    name:
      optionalString(raw.name, STORED_CALENDAR_NAME_MAX_LENGTH) ??
      DEFAULT_CALENDAR_NAME,
    color: sanitizeHexColor(raw.color, CALENDAR_COLORS[0]),
    visible: raw.visible !== false,
    ...(schoolId ? { schoolId } : {}),
    ...(schoolName ? { schoolName } : {}),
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

function parseStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(
      raw
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
}

function parseSubjects(raw: unknown): Record<string, SubjectRule> {
  if (!isRecord(raw)) return {}
  const subjects: Record<string, SubjectRule> = {}
  for (const [entryKey, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue
    const rawTitle =
      typeof value.rawTitle === "string" && value.rawTitle.trim()
        ? value.rawTitle.trim()
        : entryKey
    const rule = buildSubjectRule({
      rawTitle,
      customTitle:
        typeof value.customTitle === "string" ? value.customTitle : undefined,
      customColor:
        typeof value.customColor === "string" ? value.customColor : undefined,
      emoji: typeof value.emoji === "string" ? value.emoji : undefined,
      note: typeof value.note === "string" ? value.note : undefined,
    })
    const key = normalizeSubjectKey(rawTitle)
    if (key && rule) subjects[key] = rule
  }
  return subjects
}

function parseExamOverrides(raw: unknown): ExamOverridesSet {
  if (!isRecord(raw)) return EMPTY_EXAM_OVERRIDES
  const normalizedList = (list: unknown) => [
    ...new Set(
      parseStringList(list)
        .map((item) => normalizeSubjectKey(item))
        .filter(Boolean),
    ),
  ]
  return {
    forcedUids: parseStringList(raw.forcedUids),
    dismissedUids: parseStringList(raw.dismissedUids),
    forcedSubjects: normalizedList(raw.forcedSubjects),
    dismissedSubjects: normalizedList(raw.dismissedSubjects),
  }
}

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** Saved calendars without duplicate tokens, at most `MAX_CALENDARS`. */
function parseCalendars(raw: unknown): SavedCalendar[] {
  const seenTokens = new Set<string>()
  let remoteCount = 0
  return (Array.isArray(raw) ? raw : [])
    .map(parseSavedCalendar)
    .filter((calendar): calendar is SavedCalendar => {
      if (!calendar || seenTokens.has(calendar.token)) return false
      if (remoteCount >= MAX_CALENDARS) return false
      remoteCount += 1
      seenTokens.add(calendar.token)
      return true
    })
}

function parsePreferences(raw: unknown): WorkspacePreferences {
  const preferences = isRecord(raw) ? raw : {}
  const view = CALENDAR_VIEW_MODES.includes(
    preferences.view as CalendarViewMode,
  )
    ? (preferences.view as CalendarViewMode)
    : DEFAULT_PREFERENCES.view
  return {
    view,
    sidebarOpen:
      typeof preferences.sidebarOpen === "boolean"
        ? preferences.sidebarOpen
        : DEFAULT_PREFERENCES.sidebarOpen,
  }
}

/** Cached events of the saved calendars only. */
function parseEventCache(
  raw: unknown,
  calendars: readonly SavedCalendar[],
): Record<string, CachedCalendarEvents> {
  const tokens = new Set(calendars.map((calendar) => calendar.token))
  const eventCache: Record<string, CachedCalendarEvents> = {}
  if (!isRecord(raw)) return eventCache
  for (const [token, entry] of Object.entries(raw)) {
    if (!tokens.has(token)) continue
    const parsed = parseCachedEvents(entry)
    if (parsed) eventCache[token] = parsed
  }
  return eventCache
}

/** The workspace stored under `WORKSPACE_STORAGE_KEY`; empty when unreadable. */
export function parseWorkspace(raw: string | null): WorkspaceState {
  const data = raw ? parseJson(raw) : null
  if (!isRecord(data)) return EMPTY_WORKSPACE
  const calendars = parseCalendars(data.calendars)
  return {
    calendars,
    preferences: parsePreferences(data.preferences),
    eventCache: parseEventCache(data.eventCache, calendars),
    subjects: parseSubjects(data.subjects),
    examOverrides: parseExamOverrides(data.examOverrides),
  }
}

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** `localStorage`, or null when there is none (server) or it is blocked. */
export const browserStorage = (): StorageLike | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    // Storage blocked (privacy settings, sandboxed frame).
    return null
  }
}

/**
 * Best-effort request for persistent browser storage so the browser is less
 * likely to evict local workspace data. Silent no-op if unavailable or denied.
 */
export function requestPersistentStorage(): void {
  try {
    if (typeof navigator === "undefined") return
    const storage = navigator.storage
    if (typeof storage?.persist !== "function") return
    void Promise.resolve(storage.persist()).catch(() => undefined)
  } catch {
    // StorageManager unavailable or blocked (sandboxed frame, privacy mode).
  }
}

/** The workspace `storage` currently holds; empty when it cannot be read. */
export function readStoredWorkspace(
  storage: StorageLike | null,
  key: string,
): WorkspaceState {
  try {
    return parseWorkspace(storage?.getItem(key) ?? null)
  } catch {
    return EMPTY_WORKSPACE
  }
}

function writeWorkspace(
  storage: StorageLike,
  key: string,
  state: WorkspaceState,
) {
  try {
    storage.setItem(key, JSON.stringify(state))
  } catch {
    // Over quota: keep the calendars and preferences, drop the event cache.
    try {
      storage.setItem(key, JSON.stringify({ ...state, eventCache: {} }))
    } catch {
      // Storage unavailable: the workspace lives in memory for this visit.
    }
  }
}

/**
 * The persist middleware's storage: reads and writes the bare workspace JSON
 * (the format saved before the Zustand store), validates it on every read,
 * and never throws, whether the storage is missing, blocked or full.
 */
export const createWorkspaceStorage = (
  storage: StorageLike | null,
): PersistStorage<WorkspaceState> => ({
  getItem: (key): StorageValue<WorkspaceState> => ({
    state: readStoredWorkspace(storage, key),
    version: 0,
  }),
  setItem: (key, value) => {
    if (storage) writeWorkspace(storage, key, value.state)
  },
  removeItem: (key) => {
    try {
      storage?.removeItem(key)
    } catch {
      // Storage unavailable: nothing to remove.
    }
  },
})
