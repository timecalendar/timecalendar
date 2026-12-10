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

export function isLegacyMigrationEligible(): boolean {
  return (
    (Platform.OS === "ios" || Platform.OS === "android") &&
    applicationId === "fr.samuelprak.timecalendar" &&
    getEffectiveBackendEnvironment() === "production"
  )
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
  repository: legacyMigrationRepository,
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

export const deliverMigrationReports = createReportDelivery({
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
