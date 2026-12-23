import {
  EMPTY_EXAM_OVERRIDES,
  type ExamOverridesSet,
} from "@timecalendar/client-core/exams"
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
import { readBrowserText } from "./browserText"
import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_NAME,
  DEFAULT_PREFERENCES,
  EMPTY_WORKSPACE,
} from "./workspaceDefaults"

// The one block of `localStorage` that held the whole workspace before the
// browser's database. It is only ever read: a tab still running the old code
// writes it, and a return to the old version shows it again. What it holds is
// user-editable, so every entry is validated; a missing, blocked or corrupted
// block yields an empty workspace.

export const LEGACY_STORAGE_KEY = "tc_web_workspace_v1"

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

// Keys come back as they were stored: normalising one again can give the key of
// another subject.
function parseSubjects(raw: unknown): Record<string, SubjectRule> {
  if (!isRecord(raw)) return {}
  const subjects: Record<string, SubjectRule> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!key.trim() || !isRecord(value)) continue
    const rawTitle =
      typeof value.rawTitle === "string" && value.rawTitle.trim()
        ? value.rawTitle.trim()
        : key
    const rule = buildSubjectRule({
      rawTitle,
      customTitle:
        typeof value.customTitle === "string" ? value.customTitle : undefined,
      customColor:
        typeof value.customColor === "string" ? value.customColor : undefined,
      emoji: typeof value.emoji === "string" ? value.emoji : undefined,
      note: typeof value.note === "string" ? value.note : undefined,
    })
    if (rule) subjects[key] = rule
  }
  return subjects
}

function parseExamOverrides(raw: unknown): ExamOverridesSet {
  if (!isRecord(raw)) return EMPTY_EXAM_OVERRIDES
  return {
    forcedUids: parseStringList(raw.forcedUids),
    dismissedUids: parseStringList(raw.dismissedUids),
    forcedSubjects: parseStringList(raw.forcedSubjects),
    dismissedSubjects: parseStringList(raw.dismissedSubjects),
  }
}

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** Saved calendars without duplicate tokens. */
function parseCalendars(raw: unknown): SavedCalendar[] {
  const seenTokens = new Set<string>()
  return (Array.isArray(raw) ? raw : [])
    .map(parseSavedCalendar)
    .filter((calendar): calendar is SavedCalendar => {
      if (!calendar || seenTokens.has(calendar.token)) return false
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

/** The view preferences in a stored text; the defaults when unreadable. */
export function parseStoredPreferences(
  raw: string | null,
  property?: "preferences",
): WorkspacePreferences {
  const data = raw ? parseJson(raw) : null
  return parsePreferences(property && isRecord(data) ? data[property] : data)
}

/** The workspace of an old block; empty when it cannot be read. */
export function parseLegacyWorkspace(raw: string | null): WorkspaceState {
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

/** The old block as it is now; null when there is none, or it is blocked. */
export const readLegacyBlock = () => readBrowserText(LEGACY_STORAGE_KEY)
