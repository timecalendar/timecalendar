import type { MigrationRun } from "@/db/legacy-migration"
import {
  getBoolean,
  getString,
  setString,
  STORAGE_KEYS,
  useStoredBoolean,
  useStoredString,
} from "@/storage"

const { notificationRemoteChoice, notificationUpgrade } = STORAGE_KEYS

/** Once, after the import of a timetable of the old app. */
export function offerNotificationsAfterImport(run: MigrationRun | null) {
  if (
    !run ||
    run.state === "IN_PROGRESS" ||
    !getBoolean(STORAGE_KEYS.migrationSuppressed) ||
    getBoolean(notificationRemoteChoice) !== undefined ||
    getString(notificationUpgrade) !== undefined
  )
    return
  setString(notificationUpgrade, "offer")
}

export function useNotificationInvitation(): boolean {
  const state = useStoredString(notificationUpgrade)
  const choice = useStoredBoolean(notificationRemoteChoice)
  return state === "offer" && choice === undefined
}

export function dismissNotificationInvitation() {
  setString(notificationUpgrade, "dismissed")
}
