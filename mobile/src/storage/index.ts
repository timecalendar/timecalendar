import {
  createMMKV,
  useMMKVBoolean,
  useMMKVNumber,
  useMMKVString,
} from "react-native-mmkv"

import {
  BACKEND_ENVIRONMENTS,
  type BackendEnvironment,
} from "@/config/backend-environment"
import { isRemovingData } from "@/config/data-removal"

import {
  getMigrationEdit,
  MIGRATION_EDITS_KEY,
  recordMigrationEdit,
} from "./migration-integrity"

// Thin seam over react-native-mmkv (v4 / Nitro) — the single place the app
// touches the KV backend, so it stays swappable and feature call sites import
// @/storage, never react-native-mmkv directly (lint-enforced, see oxlint.config.mts).
// One module-scoped instance. Its id never changes, like the name of the database file
// (`@/db`). No JSON-object helper and no encryption/multi-instance until a consumer needs
// them (R-2).

const storage = createMMKV({ id: "student-data" })

export const STORAGE_KEYS = {
  theme: "settings.themePreference",
  language: "settings.languagePreference",
  timezone: "settings.timezonePreference",
  lastManualTimezone: "settings.lastManualTimezone",
  showWeekends: "settings.showWeekends",
  startupTab: "navigation.startupTab",
  migrationSuppressed: "onboarding.migrationSuppressed",
  firstLaunchOnboardingHandled: "onboarding.firstLaunchHandled",
  migrationNativeEdits: MIGRATION_EDITS_KEY,
  calendarView: "settings.calendarView",
  calendarViewRegular: "settings.calendarView.regular",
  calendarZoomPixelsPerHour: "settings.calendarZoomPixelsPerHour",
  calendarZoomPixelsPerHourRegular:
    "settings.calendarZoomPixelsPerHour.regular",
  changelogSeenVersion: "changelogSeenVersion",
  accountLeaving: "leavingAccount.step",
  copiesLeft: "leavingAccount.copiesLeft",
  phoneSessionIdentity: "phoneSession.identity",
  clientConfiguration: "clientConfiguration.lastAnswer",
  selectedBackendEnvironment: "backendEnvironment.selected",
  backendResetJournal: "backendEnvironment.resetJournal",
  schoolId: "schoolSelection.schoolId",
  schoolGroupValues: "schoolSelection.groupValues",
  hiddenEvents: "hiddenEvents.set",
  notificationFrequency: "notifications.frequency",
  notificationDaysAhead: "notifications.nbDaysAhead",
  // Shared with the Flutter importer. Never use as proof of push consent.
  notificationIsActive: "notifications.isActive",
  notificationRemoteChoice: "notifications.remoteChoice",
  notificationUpgrade: "notifications.upgrade",
  notificationSyncDirty: "notifications.sync.dirty",
  notificationSyncGeneration: "notifications.sync.generation",
  notificationRegisteredToken: "notifications.registeredToken",
  notificationPendingNativeDelete: "notifications.pendingNativeDelete",
  notificationLegacyTokenCleanupDone: "notifications.legacyTokenCleanupDone",
  notificationRegistrationToEnd: "notifications.registrationToEnd",
  notificationPermissionRequested: "notifications.permissionRequested",
  notificationPermissionRequestedInstallId:
    "notifications.permissionRequestedInstallId",
  pendingCalendarDeletes: "userCalendars.pendingServerDeletes",
  calendarRefreshProblems: "userCalendars.refreshProblems",
  calendarSyncEtag: "calendarSync.etag",
  calendarSyncDbGeneration: "calendarSync.dbGeneration",
  replacedCalendars: "userCalendars.replaced",
  feedbackLastEmail: "feedback.lastEmail",
  persistedSchoolSelectionQuery: "rq.schoolSelection.cache",
  exportGuideLkgRegistry: "exportGuides.lkg.v1",
  recentSearches: "search.recentQueries",
  classReminderPrefs: "classReminders.prefs.v1",
  widgetLastPublishedKey: "widgets.lastPublishedKey",
  watchLastSent: "watch.lastSent",
  watchLastRevision: "watch.lastRevision",
  devScreenshotNowIso: "dev.screenshotNowIso",
} as const

export type KnownStorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]
export type StorageKeyClassification =
  | "environment-independent"
  | "reset-control"
  | "backend-bound"

export const STORAGE_KEY_CLASSIFICATION = {
  [STORAGE_KEYS.theme]: "environment-independent",
  [STORAGE_KEYS.language]: "environment-independent",
  [STORAGE_KEYS.timezone]: "environment-independent",
  [STORAGE_KEYS.lastManualTimezone]: "environment-independent",
  [STORAGE_KEYS.showWeekends]: "environment-independent",
  [STORAGE_KEYS.startupTab]: "environment-independent",
  [STORAGE_KEYS.migrationSuppressed]: "backend-bound",
  [STORAGE_KEYS.firstLaunchOnboardingHandled]: "backend-bound",
  [STORAGE_KEYS.migrationNativeEdits]: "environment-independent",
  [STORAGE_KEYS.calendarView]: "environment-independent",
  [STORAGE_KEYS.calendarViewRegular]: "environment-independent",
  [STORAGE_KEYS.calendarZoomPixelsPerHour]: "environment-independent",
  [STORAGE_KEYS.calendarZoomPixelsPerHourRegular]: "environment-independent",
  [STORAGE_KEYS.changelogSeenVersion]: "environment-independent",
  [STORAGE_KEYS.accountLeaving]: "reset-control",
  // Names of stores that still have to be erased. It outlives the removal.
  [STORAGE_KEYS.copiesLeft]: "reset-control",
  // Its tokens are in secure storage (./secure.ts).
  [STORAGE_KEYS.phoneSessionIdentity]: "backend-bound",
  [STORAGE_KEYS.clientConfiguration]: "backend-bound",
  [STORAGE_KEYS.selectedBackendEnvironment]: "reset-control",
  [STORAGE_KEYS.backendResetJournal]: "reset-control",
  [STORAGE_KEYS.schoolId]: "backend-bound",
  [STORAGE_KEYS.schoolGroupValues]: "backend-bound",
  [STORAGE_KEYS.hiddenEvents]: "backend-bound",
  [STORAGE_KEYS.notificationFrequency]: "backend-bound",
  [STORAGE_KEYS.notificationDaysAhead]: "backend-bound",
  [STORAGE_KEYS.notificationIsActive]: "backend-bound",
  [STORAGE_KEYS.notificationRemoteChoice]: "backend-bound",
  [STORAGE_KEYS.notificationUpgrade]: "backend-bound",
  [STORAGE_KEYS.notificationSyncDirty]: "backend-bound",
  [STORAGE_KEYS.notificationSyncGeneration]: "backend-bound",
  [STORAGE_KEYS.notificationRegisteredToken]: "backend-bound",
  [STORAGE_KEYS.notificationPendingNativeDelete]: "environment-independent",
  [STORAGE_KEYS.notificationLegacyTokenCleanupDone]: "environment-independent",
  // Left by a removal of the data, until the server and the phone have both
  // forgotten the push token.
  [STORAGE_KEYS.notificationRegistrationToEnd]: "reset-control",
  [STORAGE_KEYS.notificationPermissionRequested]: "environment-independent",
  [STORAGE_KEYS.notificationPermissionRequestedInstallId]:
    "environment-independent",
  [STORAGE_KEYS.pendingCalendarDeletes]: "backend-bound",
  [STORAGE_KEYS.calendarRefreshProblems]: "backend-bound",
  [STORAGE_KEYS.calendarSyncEtag]: "backend-bound",
  [STORAGE_KEYS.calendarSyncDbGeneration]: "backend-bound",
  [STORAGE_KEYS.replacedCalendars]: "backend-bound",
  [STORAGE_KEYS.feedbackLastEmail]: "backend-bound",
  [STORAGE_KEYS.persistedSchoolSelectionQuery]: "backend-bound",
  [STORAGE_KEYS.exportGuideLkgRegistry]: "backend-bound",
  [STORAGE_KEYS.recentSearches]: "backend-bound",
  // Device-local opt-in reminders: the student's choice survives a backend
  // switch (the reminders re-plan from whatever events the new backend syncs).
  [STORAGE_KEYS.classReminderPrefs]: "environment-independent",
  [STORAGE_KEYS.widgetLastPublishedKey]: "backend-bound",
  // A whole timetable.
  [STORAGE_KEYS.watchLastSent]: "backend-bound",
  // A number. It outlives a removal, and grows during one: the watch refuses a document
  // whose revision is not higher, and the empty one must not be refused.
  [STORAGE_KEYS.watchLastRevision]: "reset-control",
  [STORAGE_KEYS.devScreenshotNowIso]: "environment-independent",
} as const satisfies Record<KnownStorageKey, StorageKeyClassification>

export interface BackendResetJournal {
  version: 1
  current: BackendEnvironment
  target: BackendEnvironment
}

export type BackendResetJournalRead =
  | { state: "absent" }
  | { state: "malformed" }
  | { state: "valid"; journal: BackendResetJournal }

const isBackendEnvironment = (value: unknown): value is BackendEnvironment =>
  BACKEND_ENVIRONMENTS.includes(value as BackendEnvironment)

export function readBackendResetJournal(): BackendResetJournalRead {
  const raw = getString(STORAGE_KEYS.backendResetJournal)
  if (raw === undefined) return { state: "absent" }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== "object") {
      return { state: "malformed" }
    }
    const record = parsed as Record<string, unknown>
    if (
      record.version !== 1 ||
      !isBackendEnvironment(record.current) ||
      !isBackendEnvironment(record.target)
    ) {
      return { state: "malformed" }
    }
    return {
      state: "valid",
      journal: {
        version: 1,
        current: record.current,
        target: record.target,
      },
    }
  } catch {
    return { state: "malformed" }
  }
}

export function writeBackendResetJournal(journal: BackendResetJournal): void {
  setString(STORAGE_KEYS.backendResetJournal, JSON.stringify(journal))
}

export function clearBackendResetJournal(): void {
  remove(STORAGE_KEYS.backendResetJournal)
}

export function clearBackendBoundStorage(): void {
  calendarSyncGenerationFloor += 1
  for (const key of storage.getAllKeys()) {
    const classification = (
      STORAGE_KEY_CLASSIFICATION as Record<
        string,
        StorageKeyClassification | undefined
      >
    )[key]
    if (
      classification !== "environment-independent" &&
      classification !== "reset-control"
    ) {
      storage.remove(key)
      // On a full phone MMKV refuses without an error, and keeps the value.
      if (storage.contains(key)) throw new Error("A value was not removed")
    }
  }
}

const FILLER_KEY = "leavingAccount.filler"
/** More than one memory page of any phone: MMKV makes no smaller file. */
const FILLER_MIN_LENGTH = 64 * 1024

/**
 * MMKV only adds to its file: a value that was replaced or removed stays readable there,
 * and neither `trim` nor `clearAll` writes over it. After `trim` the file is one memory
 * page, or at most twice what it holds. A filler longer than that makes MMKV write the
 * values that stay at the start of the file, and the filler over all the rest.
 *
 * Only for a phone that was just emptied. MMKV moves the values that stay inside the
 * file: when the app is killed at that moment, the next start can find a file that is
 * not valid, and drops all of it.
 */
export function overwriteRemovedValues(): void {
  // Left when the app was killed below: it must not count in the length of the next one.
  storage.remove(FILLER_KEY)
  storage.trim()
  try {
    storage.set(
      FILLER_KEY,
      "0".repeat(2 * storage.byteSize + FILLER_MIN_LENGTH),
    )
  } finally {
    storage.remove(FILLER_KEY)
    storage.trim()
  }
}

export function getString(key: string): string | undefined {
  return storage.getString(key)
}

/** A removal of the data is over: work that finishes late writes nothing. */
const isClosed = (key: string): boolean =>
  isRemovingData() &&
  (STORAGE_KEY_CLASSIFICATION as Record<string, StorageKeyClassification>)[
    key
  ] !== "reset-control"

export function setString(key: string, value: string): void {
  if (isClosed(key)) return
  storage.set(key, value)
  recordMigrationEdit(storage, key, value)
}

export function getBoolean(key: string): boolean | undefined {
  return storage.getBoolean(key)
}

export function setBoolean(key: string, value: boolean): void {
  if (isClosed(key)) return
  storage.set(key, value)
  recordMigrationEdit(storage, key, value)
}

export function getNumber(key: string): number | undefined {
  return storage.getNumber(key)
}

export function setNumber(key: string, value: number): void {
  if (isClosed(key)) return
  storage.set(key, value)
  recordMigrationEdit(storage, key, value)
}

export function getNativeEditFingerprint(key: string): string | undefined {
  return getMigrationEdit(storage, key)
}

export function has(key: string): boolean {
  return storage.contains(key)
}

export function remove(key: string): void {
  storage.remove(key)
}

let calendarSyncGenerationFloor = 0

/**
 * Monotonic generation of local SQLite calendar state (bumped on `putBack()`,
 * calendar add/remove/replace, reset/clear, or non-sync event writes). Used to
 * bind cached conditional sync ETags to the exact local snapshot they came from.
 */
export function readCalendarSyncDbGeneration(): number {
  const stored = getNumber(STORAGE_KEYS.calendarSyncDbGeneration) ?? 0
  return Math.max(calendarSyncGenerationFloor, stored)
}

/**
 * Advances the local calendar DB generation and drops any cached sync ETag so
 * the next sync performs an unconditional 200 fetch. Never throws on a full disk.
 */
export function invalidateCalendarSyncEtag(): number {
  const next = readCalendarSyncDbGeneration() + 1
  calendarSyncGenerationFloor = next
  try {
    setNumber(STORAGE_KEYS.calendarSyncDbGeneration, next)
  } catch {
    // Full disk: in-memory floor still prevents stale ETag reuse in this session.
  }
  try {
    remove(STORAGE_KEYS.calendarSyncEtag)
  } catch {
    // Best-effort cache clear; never breaks a database write.
  }
  return next
}

// A JSON-array-of-strings type guard, shared by the total array parsers below and
// their callers (school-selection group values, the hidden-events record fields).
export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
}

// The single total parser for a JSON-encoded array stored as a KV blob —
// consolidating school-selection's parseGroupValues, the hidden-events record-
// field parse, and calendar-sync's decodeJsonArray. It reproduces their posture
// VERBATIM: this guards irreplaceable, no-server-backup local data, so an
// undefined, non-JSON, non-array, or guard-failing value decodes to the empty
// array and NEVER throws. The optional `guard` validates the whole parsed array
// (e.g. isStringArray); with no `guard` it casts `as T[]` WITHOUT element
// validation (the exact decodeJsonArray behavior — the calendar-sync columns are
// notNull, so `raw` is always a string there and the undefined branch is unreached).
export function parseJsonArray<T>(
  raw: string | undefined,
  guard?: (v: unknown) => v is T[],
): T[] {
  if (raw === undefined) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    if (guard !== undefined && !guard(parsed)) return []
    return parsed as T[]
  } catch {
    return []
  }
}

// Reactive read bound to the seam's module-scoped instance (MMKV v4's
// useMMKVString → useSyncExternalStore over addOnValueChangedListener), so a
// preference change re-renders its consumers (design D3). Read-only: writes
// stay on the imperative setString above, keeping one write path. It lives here
// because react-native-mmkv is lint-banned outside the seam — feature code reads
// preferences through this, never the backend.
export function useStoredString(key: string): string | undefined {
  return useMMKVString(key, storage)[0]
}

// The reactive parsed read — the shared `parser(useStoredString(key))` pairing
// that settings prefs, school selection, and hidden events each wrote by hand.
// Read-only (same posture as useStoredString): the parser total-decodes the
// reactive raw string into the typed value on every change. It calls
// useStoredString once, unconditionally, so it substitutes for the hand-written
// pair without touching the hooks-rules contract.
export function useParsedStoredString<T>(
  key: string,
  parser: (raw: string | undefined) => T,
): T {
  return parser(useStoredString(key))
}

// The boolean/number reactive variants, added alongside useStoredString when the
// notifications prefs feature (the source-of-truth subscription store, ADR 027)
// needed reactive boolean (isActive) and number (nbDaysAhead) reads. Same
// read-only posture — writes stay on the imperative setBoolean/setNumber.
export function useStoredBoolean(key: string): boolean | undefined {
  return useMMKVBoolean(key, storage)[0]
}

export function useStoredNumber(key: string): number | undefined {
  return useMMKVNumber(key, storage)[0]
}

// A synchronous Storage-shaped adapter over the seam's instance, for the
// TanStack Query offline persister (createSyncStoragePersister, ADR 013 / D1).
// It lives HERE — not in the query feature — because react-native-mmkv is
// lint-banned outside src/storage/: the persister rides the seam, never the
// backend. MMKV is synchronous (JSI/Nitro), so the sync Storage shape is the
// natural fit (no async restore gate). getItem returns null (not undefined) on
// a miss, which is what createSyncStoragePersister expects.
export const mmkvQueryStorage = {
  getItem(key: string): string | null {
    return getString(key) ?? null
  },
  setItem(key: string, value: string): void {
    setString(key, value)
  },
  removeItem(key: string): void {
    remove(key)
  },
}
