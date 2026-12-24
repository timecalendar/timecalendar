import type { WorkspacePreferences } from "../types"
import { readBrowserText, writeBrowserText } from "./browserText"
import { parseStoredPreferences, readLegacyBlock } from "./legacyWorkspace"
import { DEFAULT_PREFERENCES } from "./workspaceDefaults"

// How this browser shows the timetable. Not a student's work: it stays in
// `localStorage`, which answers at once.

export const PREFERENCES_STORAGE_KEY = "tc_web_preferences_v1"

export const savePreferences = (preferences: WorkspacePreferences) =>
  writeBrowserText(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences))

const readSaved = () => readBrowserText(PREFERENCES_STORAGE_KEY)
const readOld = () => parseStoredPreferences(readLegacyBlock(), "preferences")

/** The saved preferences; the first time, those of the old block. */
export function readPreferences(): WorkspacePreferences {
  const saved = readSaved()
  const found = saved ? parseStoredPreferences(saved) : readOld()
  return found ?? DEFAULT_PREFERENCES
}

/** Saves those of the old block, once. */
export function importPreferences(): void {
  // Those of a block that cannot be read now may come back.
  const old = readSaved() ? null : readOld()
  if (old) savePreferences(old)
}
