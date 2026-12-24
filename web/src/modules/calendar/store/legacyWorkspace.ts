import {
  EMPTY_EXAM_OVERRIDES,
  type ExamOverridesSet,
} from "@timecalendar/client-core/exams"
import { isValidCalendarToken } from "../business/calendarToken"
import { cutClassId } from "../business/classId"
import { cutTitle } from "../business/longTitles"
import { buildSubjectRule } from "../business/subjectOverrides"
import {
  parseCalendarEvent,
  parseInstant,
  sanitizeHexColor,
  STORED_CALENDAR_NAME_MAX_LENGTH,
} from "../data/mappers/calendars"
import {
  CALENDAR_VIEW_MODES,
  type CalendarEventData,
  type CalendarViewMode,
  type WorkspacePreferences,
} from "../types"
import { readBrowserText } from "./browserText"
import { DEFAULT_PREFERENCES } from "./workspaceDefaults"
import type { CalendarRow, SubjectRow } from "./workspaceRows"

// The one block of `localStorage` that held the whole workspace before the
// browser's database. It is only ever read: a tab still running the old code
// writes it, and a return to the old version shows it again. What it holds is
// user-editable, so every entry is validated, and only what was really there and
// valid is returned: a default would look like an edit of the student.

export const LEGACY_STORAGE_KEY = "tc_web_workspace_v1"

type UnknownRecord = Record<string, unknown>
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const optionalString = (value: unknown, max = 200) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : undefined

/** What an item of the block says. */
export type LegacyItem<Values> = {
  /** Its fields that are there and valid. */
  values: Values
  /**
   * The fields that are there and not valid, or not there and always saved.
   * Without any, a field that is not there was cleared. Otherwise a missing
   * field proves nothing.
   */
  damaged: string[]
}

type CalendarFields = Partial<
  Pick<CalendarRow, "name" | "color" | "visible" | "schoolId" | "schoolName">
>
type SubjectFields = Partial<
  Pick<SubjectRow, "rawTitle" | "title" | "color" | "emoji" | "note">
>

export type LegacyCalendar = LegacyItem<CalendarFields & { id: string }> & {
  token: string
  lastSyncedAt?: string
}
export type LegacySubject = LegacyItem<SubjectFields>

/** Reads an item from what each field holds and the valid value found there. */
function readItem<Values extends object>(
  fields: {
    [Name in keyof Values]-?: readonly [
      held: unknown,
      value: Values[Name] | undefined,
    ]
  },
  required: readonly (keyof Values)[],
): LegacyItem<Values> {
  const values: Partial<Values> = {}
  const damaged: string[] = []
  for (const name of Object.keys(fields) as (keyof Values)[]) {
    const [held, value] = fields[name]
    if (value !== undefined) values[name] = value
    else if (held !== undefined || required.includes(name))
      damaged.push(name as string)
  }
  return { values: values as Values, damaged }
}

function parseCalendar(raw: unknown): LegacyCalendar | null {
  if (!isRecord(raw)) return null
  const id = optionalString(raw.id, 100)
  const token = optionalString(raw.token, 128)
  if (!id || !token) return null
  if (!isValidCalendarToken(token)) return null
  const { name, color, visible, schoolId, schoolName } = raw
  const { values, damaged } = readItem<CalendarFields>(
    {
      name: [name, optionalString(name, STORED_CALENDAR_NAME_MAX_LENGTH)],
      color: [color, sanitizeHexColor(color, "") || undefined],
      visible: [visible, typeof visible === "boolean" ? visible : undefined],
      schoolId: [schoolId, optionalString(schoolId, 100)],
      schoolName: [schoolName, optionalString(schoolName)],
    },
    ["name", "color", "visible"],
  )
  const lastSyncedAt = parseInstant(raw.lastSyncedAt)
  return {
    token,
    values: { id, ...values },
    damaged,
    ...(lastSyncedAt ? { lastSyncedAt } : {}),
  }
}

export type LegacyTimetable = {
  syncedAt: string
  events: CalendarEventData[]
  /** Every event is valid, and none has a title or an id that was cut. */
  whole: boolean
}

/** Whether `text` is what `cut` gives for a longer one. */
const isCut = (text: string, cut: (longer: string) => string) =>
  cut(`${text}+`) === text

// Cached events went through the parser before they were stored, but the
// storage is user-editable: they are validated again on the way back.
function parseTimetable(raw: unknown): LegacyTimetable | null {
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
  return {
    syncedAt,
    events,
    whole:
      events.length === raw.events.length &&
      !events.some(
        ({ title, uid }) => isCut(title, cutTitle) || isCut(uid, cutClassId),
      ),
  }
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

function parseSubject(raw: unknown, key: string): LegacySubject | null {
  if (!isRecord(raw)) return null
  const text = (value: unknown) =>
    typeof value === "string" ? value : undefined
  const rawTitle = text(raw.rawTitle)?.trim() || undefined
  const rule = buildSubjectRule({
    rawTitle: rawTitle ?? key,
    customTitle: text(raw.customTitle),
    customColor: text(raw.customColor),
    emoji: text(raw.emoji),
    note: text(raw.note),
  })
  const subject = readItem<SubjectFields>(
    {
      rawTitle: [raw.rawTitle, rawTitle],
      title: [raw.customTitle, rule?.customTitle],
      color: [raw.customColor, rule?.customColor],
      emoji: [raw.emoji, rule?.emoji],
      note: [raw.note, rule?.note],
    },
    ["rawTitle"],
  )
  // The old version removed a subject with nothing left in it.
  return rule || subject.damaged.length > 0 ? subject : null
}

// Keys come back as they were stored: normalising one again can give the key of
// another subject.
function parseSubjects(raw: unknown): Record<string, LegacySubject> {
  if (!isRecord(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) => {
      const subject = key.trim() ? parseSubject(value, key) : null
      return subject ? [[key, subject]] : []
    }),
  )
}

/** Whether every part and every item that is there is of the right kind. */
const isWhole = ({
  calendars = [],
  subjects = {},
  examOverrides = {},
}: UnknownRecord) =>
  Array.isArray(calendars) &&
  calendars.every((calendar) => parseCalendar(calendar) !== null) &&
  isRecord(subjects) &&
  Object.values(subjects).every(isRecord) &&
  isRecord(examOverrides) &&
  Object.values(examOverrides).every(
    (list) =>
      Array.isArray(list) && list.every((item) => typeof item === "string"),
  )

function parseExamOverrides(raw: unknown): ExamOverridesSet {
  if (!isRecord(raw)) return EMPTY_EXAM_OVERRIDES
  return {
    forcedUids: parseStringList(raw.forcedUids),
    dismissedUids: parseStringList(raw.dismissedUids),
    forcedSubjects: parseStringList(raw.forcedSubjects),
    dismissedSubjects: parseStringList(raw.dismissedSubjects),
  }
}

/** The object in a stored text; null when it is damaged. */
const parseRecord = (raw: string | null | undefined): UnknownRecord | null => {
  try {
    const data: unknown = JSON.parse(raw ?? "")
    return isRecord(data) ? data : null
  } catch {
    return null
  }
}

/** The calendars, without duplicate tokens. */
function parseCalendars(raw: unknown): LegacyCalendar[] {
  const seenTokens = new Set<string>()
  return (Array.isArray(raw) ? raw : [])
    .map(parseCalendar)
    .filter((calendar): calendar is LegacyCalendar => {
      if (!calendar || seenTokens.has(calendar.token)) return false
      seenTokens.add(calendar.token)
      return true
    })
}

function parsePreferences(preferences: UnknownRecord): WorkspacePreferences {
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

/** The view preferences in a stored text; null when it is damaged. */
export function parseStoredPreferences(
  raw: string | null | undefined,
  property?: "preferences",
): WorkspacePreferences | null {
  const data = parseRecord(raw)
  if (!data || !property) return data && parsePreferences(data)
  const nested = data[property]
  return parsePreferences(isRecord(nested) ? nested : {})
}

export type LegacyBlock = {
  /** False when a part or an item could not be read: it can come back later. */
  isWhole: boolean
  calendars: LegacyCalendar[]
  subjects: Record<string, LegacySubject>
  examOverrides: ExamOverridesSet
  /** Parsed when asked for: a timetable can hold thousands of events. */
  timetableOf: (token: string) => LegacyTimetable | null
  /** When that timetable was fetched; empty without a valid one. */
  syncedAtOf: (token: string) => string
}

/** What an old block says; null when it is damaged. */
export function parseLegacyBlock(raw: string): LegacyBlock | null {
  const data = parseRecord(raw)
  if (!data) return null
  const cache = isRecord(data.eventCache) ? data.eventCache : {}
  const entryOf = (token: string) =>
    Object.hasOwn(cache, token) ? cache[token] : undefined
  return {
    isWhole: isWhole(data),
    calendars: parseCalendars(data.calendars),
    subjects: parseSubjects(data.subjects),
    examOverrides: parseExamOverrides(data.examOverrides),
    timetableOf: (token) => parseTimetable(entryOf(token)),
    syncedAtOf: (token) => {
      const entry = entryOf(token)
      return (isRecord(entry) && parseInstant(entry.syncedAt)) || ""
    },
  }
}

/** The old block as it is now; null when there is none, undefined if blocked. */
export const readLegacyBlock = () => readBrowserText(LEGACY_STORAGE_KEY)
