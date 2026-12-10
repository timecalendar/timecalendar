import { getString, remove, setString } from "@/storage"

import {
  encodeGroupValues,
  parseGroupValues,
  parseSchoolId,
  type SchoolSelection,
  SELECTION_KEYS,
} from "./types"

// Imperative get/set for the school selection over the @/storage seam, mirroring
// settings/prefs/store.ts: pure, total reads. The reactive read lives in hooks.ts.

// The current selection, or undefined if no school is selected. Total: an
// unset/corrupt store reads as "no selection".
export function getSelection(): SchoolSelection | undefined {
  const schoolId = parseSchoolId(getString(SELECTION_KEYS.schoolId))
  if (schoolId === undefined) return undefined
  return {
    schoolId,
    groupValues: parseGroupValues(getString(SELECTION_KEYS.groupValues)),
  }
}

// Select a school. Resets the group selection (a new school's groups differ).
export function selectSchool(schoolId: string): void {
  setString(SELECTION_KEYS.schoolId, schoolId)
  remove(SELECTION_KEYS.groupValues)
}

// Select the group value(s) within the already-selected school.
export function selectGroup(values: string[]): void {
  setString(SELECTION_KEYS.groupValues, encodeGroupValues(values))
}

export function clearSelection(): void {
  remove(SELECTION_KEYS.schoolId)
  remove(SELECTION_KEYS.groupValues)
}

// Whether a school is selected (the dormant group-picker path, D3). This is NOT
// "onboarding complete": real imports write user_calendars, never this
// selection. First-launch onboarding is decided by the onboarding feature's
// gate from user_calendars + its own handled flag (G3-C1).
export function hasSelection(): boolean {
  return getSelection() !== undefined
}
