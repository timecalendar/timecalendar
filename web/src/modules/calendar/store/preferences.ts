import type { WorkspacePreferences } from "../types"
import { readBrowserText, writeBrowserText } from "./browserText"
import { parseStoredPreferences, readLegacyBlock } from "./legacyWorkspace"
import { DEFAULT_PREFERENCES } from "./workspaceDefaults"

// How this browser shows the timetable. Not a student's work: it stays in
// `localStorage`, which answers at once.

export const PREFERENCES_STORAGE_KEY = "tc_web_preferences_v1"

export const savePreferences = (preferences: WorkspacePreferences) =>
  writeBrowserText(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences))

/** The saved preferences; the first time, those of the old block. */
export function readPreferences(): WorkspacePreferences {
  const saved = readBrowserText(PREFERENCES_STORAGE_KEY)
  if (saved) return parseStoredPreferences(saved) ?? DEFAULT_PREFERENCES
  const old = parseStoredPreferences(readLegacyBlock(), "preferences")
  // Those of a block that cannot be read now may come back.
  if (old) savePreferences(old)
  return old ?? DEFAULT_PREFERENCES
}
