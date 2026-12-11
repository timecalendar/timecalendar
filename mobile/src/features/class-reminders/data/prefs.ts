import { getString, setString, useParsedStoredString } from "@/storage"

import {
  CLASS_REMINDER_PREFS_KEY,
  type ClassReminderPrefs,
  encodeClassReminderPrefs,
  parseClassReminderPrefs,
} from "./types"

// The local source of truth for the class-reminder preferences. Mirrors
// notifications/data/prefs.ts: imperative get/update over the @/storage seam,
// every read validated through the total parser, plus a reactive read so the
// settings screen, the opt-in card and the scheduler runtime re-render on a
// change. This is the ONLY place the class-reminders feature touches @/storage.

export function getClassReminderPrefs(): ClassReminderPrefs {
  return parseClassReminderPrefs(getString(CLASS_REMINDER_PREFS_KEY))
}

/** Merge a partial change into the stored record (re-validated on the way in). */
export function updateClassReminderPrefs(
  change: Partial<ClassReminderPrefs>,
): ClassReminderPrefs {
  const next = parseClassReminderPrefs(
    encodeClassReminderPrefs({ ...getClassReminderPrefs(), ...change }),
  )
  setString(CLASS_REMINDER_PREFS_KEY, encodeClassReminderPrefs(next))
  return next
}

export function useClassReminderPrefs(): ClassReminderPrefs {
  return useParsedStoredString(
    CLASS_REMINDER_PREFS_KEY,
    parseClassReminderPrefs,
  )
}
