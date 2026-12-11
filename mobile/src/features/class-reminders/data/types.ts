// The class-reminder preferences: one device-local record (nothing is sent to a
// server — the reminders are scheduled on the device). Stored as ONE JSON
// string under a single MMKV key and decoded through a TOTAL parser: unset /
// corrupt / legacy / out-of-range fields fall back to their default one by one,
// never throw, mirroring notifications/data/types.ts.
//
// OPT-IN ONLY: `enabled` defaults to false, so no existing user is ever
// surprised by a buzz. The per-trigger defaults below only take effect once the
// student turns the master switch on.

export const CLASS_REMINDER_LEAD_MINUTES = [15, 30, 60, 90] as const
export type ClassReminderLeadMinutes =
  (typeof CLASS_REMINDER_LEAD_MINUTES)[number]

export interface ClassReminderPrefs {
  /** The master switch. OFF by default — strictly opt-in. */
  enabled: boolean
  /** A reminder before the first class of each day. */
  firstClassEnabled: boolean
  firstClassLeadMinutes: ClassReminderLeadMinutes
  /** 15 min before any class that follows a break of two hours or more. */
  postGapEnabled: boolean
  /** Exams, and classes with unchecked checklist items (listed in the body). */
  examsAndChecklistsEnabled: boolean
  /** A reminder before EVERY class — OFF by default (it is noisy). */
  everyClassEnabled: boolean
  /** The evening-before briefing ("Demain : 4 cours à partir de 08:00"). */
  eveningBriefingEnabled: boolean
  eveningBriefingHour: number
  eveningBriefingMinute: number
  /** No briefing at all when the next day has no class (weekends, holidays). */
  silentWhenNoClasses: boolean
  /** The import-result opt-in card was answered ("Activer" or "Plus tard"). */
  onboardingPromptDismissed: boolean
}

export const CLASS_REMINDER_DEFAULTS: ClassReminderPrefs = {
  enabled: false,
  firstClassEnabled: true,
  firstClassLeadMinutes: 30,
  postGapEnabled: true,
  examsAndChecklistsEnabled: true,
  everyClassEnabled: false,
  eveningBriefingEnabled: true,
  eveningBriefingHour: 20,
  eveningBriefingMinute: 30,
  silentWhenNoClasses: true,
  onboardingPromptDismissed: false,
}

// The single flat storage key (registered and classified in @/storage).
export const CLASS_REMINDER_PREFS_KEY = "classReminders.prefs.v1"

/** The on/off fields (the settings switches). */
export type ClassReminderToggle = {
  [K in keyof ClassReminderPrefs]: ClassReminderPrefs[K] extends boolean
    ? K
    : never
}[keyof ClassReminderPrefs]

const BOOLEAN_KEYS: readonly ClassReminderToggle[] = [
  "enabled",
  "firstClassEnabled",
  "postGapEnabled",
  "examsAndChecklistsEnabled",
  "everyClassEnabled",
  "eveningBriefingEnabled",
  "silentWhenNoClasses",
  "onboardingPromptDismissed",
]

export function parseLeadMinutes(raw: unknown): ClassReminderLeadMinutes {
  return CLASS_REMINDER_LEAD_MINUTES.includes(raw as ClassReminderLeadMinutes)
    ? (raw as ClassReminderLeadMinutes)
    : CLASS_REMINDER_DEFAULTS.firstClassLeadMinutes
}

function parseInteger(
  raw: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  return typeof raw === "number" &&
    Number.isInteger(raw) &&
    raw >= min &&
    raw <= max
    ? raw
    : fallback
}

/** Total decode of the stored JSON record: never throws, field by field. */
export function parseClassReminderPrefs(
  raw: string | undefined,
): ClassReminderPrefs {
  if (raw === undefined) return CLASS_REMINDER_DEFAULTS
  let record: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return CLASS_REMINDER_DEFAULTS
    record = parsed as Record<string, unknown>
  } catch {
    return CLASS_REMINDER_DEFAULTS
  }
  const prefs: ClassReminderPrefs = { ...CLASS_REMINDER_DEFAULTS }
  for (const key of BOOLEAN_KEYS) {
    const value = record[key]
    if (typeof value === "boolean") prefs[key] = value
  }
  prefs.firstClassLeadMinutes = parseLeadMinutes(record.firstClassLeadMinutes)
  prefs.eveningBriefingHour = parseInteger(
    record.eveningBriefingHour,
    0,
    23,
    CLASS_REMINDER_DEFAULTS.eveningBriefingHour,
  )
  prefs.eveningBriefingMinute = parseInteger(
    record.eveningBriefingMinute,
    0,
    59,
    CLASS_REMINDER_DEFAULTS.eveningBriefingMinute,
  )
  return prefs
}

export function encodeClassReminderPrefs(prefs: ClassReminderPrefs): string {
  return JSON.stringify(prefs)
}
