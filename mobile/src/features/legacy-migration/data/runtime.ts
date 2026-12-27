import {
  applicationId,
  nativeApplicationVersion,
  nativeBuildVersion,
} from "expo-application"
import { AppState, Platform } from "react-native"

import { migrationReportControllerAccept } from "@/api/generated/migration-reports/migration-reports"
import type { CreateMigrationReportDto } from "@/api/generated/timeCalendar.schemas"
import { ApiError } from "@/api/mutator"
import { legacyMigrationRepository, newId } from "@/db"
import { getEffectiveBackendEnvironment } from "@/features/environment/data/store"
import { migrationNativeStore } from "@/storage/migration-participants"

import { createLegacyImporter } from "./engine"
import { getLegacyMigrationSource, readLegacyBytes } from "./native-source"
import { createReportDelivery } from "./outbox"
import { withRecordImport } from "./record-import"
import { withTaskImport } from "./task-import"

export function isLegacyMigrationEligible(): boolean {
  return (
    (Platform.OS === "ios" || Platform.OS === "android") &&
    applicationId === "fr.samuelprak.timecalendar" &&
    getEffectiveBackendEnvironment() === "production"
  )
}

// A Phase-09 run left IN_PROGRESS to retry a transient failure on a later
// launch (iOS data protection, a busy file): the student's v3 calendars have
// not arrived yet, so first-launch onboarding must not treat them as a fresh
// install (G3-C1). An unreadable journal reads as "not pending": the importer
// itself reports it, and a gate must never wait on it forever.
export function isLegacyMigrationPending(): boolean {
  if (!isLegacyMigrationEligible()) return false
  try {
    return legacyMigrationRepository.getRun()?.state === "IN_PROGRESS"
  } catch {
    return false
  }
}

/**
 * False while the timetable of the old app can still arrive: a phone without a run has
 * not looked for it yet. Throws when the database cannot be read.
 */
export function isLegacyImportSettled(): boolean {
  if (!isLegacyMigrationEligible()) return true
  const run = legacyMigrationRepository.getRun()
  return run !== null && run.state !== "IN_PROGRESS"
}

/**
 * iOS can launch the app in the background (App Prewarming, a push wake-up)
 * before the first unlock, while `Documents/` and the user defaults are still
 * encrypted. The importer reads them only once the app is active.
 */
export function waitForForeground(): Promise<void> {
  if (AppState.currentState === "active") return Promise.resolve()
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return
      subscription.remove()
      resolve()
    })
  })
}

export const runLegacyMigration = createLegacyImporter({
  repository: withTaskImport(withRecordImport(legacyMigrationRepository)),
  native: migrationNativeStore,
  eligible: isLegacyMigrationEligible,
  discover: getLegacyMigrationSource,
  read: readLegacyBytes,
  whenForeground: waitForForeground,
  now: () => new Date(),
  newId,
  release: {
    platform: Platform.OS === "ios" ? "ios" : "android",
    targetAppVersion: nativeApplicationVersion ?? "0.0.0",
    targetBuild: nativeBuildVersion ?? "0",
    osMajorVersion: Number.parseInt(String(Platform.Version), 10),
  },
})

const deliverReportOutbox = createReportDelivery({
  repository: legacyMigrationRepository,
  eligible: isLegacyMigrationEligible,
  now: () => new Date(),
  async send(payload) {
    try {
      await migrationReportControllerAccept(
        JSON.parse(payload) as CreateMigrationReportDto,
      )
      return 200
    } catch (error) {
      if (error instanceof ApiError) return error.status
      throw error
    }
  },
})

/**
 * Deliver what the outbox owes. Resolves `true` when there is nothing left to
 * wait for: the outbox is drained AND no migration run is still IN_PROGRESS
 * (a retrying run enqueues its report when it settles). The report runtime
 * stops its timer then, instead of waking SQLite every minute forever (G3-Mi7).
 */
export async function deliverMigrationReports(): Promise<boolean> {
  const drained = await deliverReportOutbox()
  return drained && !isLegacyMigrationPending()
}
