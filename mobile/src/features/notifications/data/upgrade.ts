import type { MigrationRun } from "@/db/legacy-migration"
import {
  getBoolean,
  getString,
  setBoolean,
  setString,
  STORAGE_KEYS,
  useStoredBoolean,
  useStoredString,
} from "@/storage"
import { nativeFingerprint } from "@/storage/migration-integrity"

import { getRegisteredFcmTokens } from "./prefs"

const { notificationRemoteChoice, notificationUpgrade } = STORAGE_KEYS

// Older v4 builds shared a key with the importer. A matching write on a
// retry can be Flutter's own write immediately before an interruption.
function wasStudentChoice(value: boolean, run: MigrationRun | null) {
  if (!run) return true
  if (run.state === "IN_PROGRESS") return false
  const entry = run.progress.participants.notification_calendar
  if (!entry) return run.attemptCount === 1 || !run.sqliteCommitted
  return (
    entry.result === "skipped_conflict" ||
    (entry.result === "already_present" && run.attemptCount === 1) ||
    entry.hash !== nativeFingerprint(value)
  )
}

/** Once, before any new import. A crash before the marker repeats only this step. */
export function prepareNotificationUpgrade(readRun: () => MigrationRun | null) {
  if (getString(notificationUpgrade) !== undefined) return
  const old = getBoolean(STORAGE_KEYS.notificationIsActive)
  if (
    getBoolean(notificationRemoteChoice) === undefined &&
    old !== undefined &&
    wasStudentChoice(old, readRun())
  ) {
    setBoolean(notificationRemoteChoice, old)
  }
  // An older v4 default could also have registered the phone automatically.
  // Remember this before cleanup removes the only trace of that registration.
  setString(
    notificationUpgrade,
    getRegisteredFcmTokens().length ? "registered" : "checked",
  )
}

export function finishNotificationUpgrade(run: MigrationRun | null) {
  if (
    run?.state === "IN_PROGRESS" ||
    getBoolean(notificationRemoteChoice) !== undefined
  )
    return
  const state = getString(notificationUpgrade)
  if (state === "registered") {
    setString(notificationUpgrade, "previouslyRegistered")
  } else if (
    state === "checked" &&
    run &&
    getBoolean(STORAGE_KEYS.migrationSuppressed)
  ) {
    setString(notificationUpgrade, "offer")
  }
}

export function useNotificationInvitation() {
  const state = useStoredString(notificationUpgrade)
  const choice = useStoredBoolean(notificationRemoteChoice)
  return choice === undefined ? state : undefined
}

export function dismissNotificationInvitation() {
  const state = getString(notificationUpgrade)
  if (state === "offer" || state === "previouslyRegistered")
    setString(notificationUpgrade, "dismissed")
}
