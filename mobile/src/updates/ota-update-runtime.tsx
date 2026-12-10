import { useUpdates } from "expo-updates"
import { useEffect } from "react"
import { AppState } from "react-native"

import { recordUnknownError, setCrashlyticsAttributes } from "@/firebase"

import { getForegroundUpdateController } from "./foreground-updates"
import { clearNotificationNavigation } from "./reload-guard"

let attributesInstalled = false

/**
 * Owns OTA observability and silent foreground-boundary application through
 * the shared foreground-update controller (foreground-updates.ts).
 */
export function OtaUpdateRuntime() {
  const { currentlyRunning, isUpdatePending } = useUpdates()

  useEffect(() => {
    if (attributesInstalled) {
      return
    }
    attributesInstalled = true

    void setCrashlyticsAttributes({
      otaUpdateId: currentlyRunning.updateId ?? "embedded",
      otaChannel: currentlyRunning.channel ?? "",
      otaRuntimeVersion: currentlyRunning.runtimeVersion ?? "",
      otaCreatedAt: currentlyRunning.createdAt?.toISOString() ?? "",
      otaIsEmbedded: String(currentlyRunning.isEmbeddedLaunch),
    }).catch((error: unknown) => {
      recordUnknownError(error, "ota/attributes")
    })
  }, [currentlyRunning])

  useEffect(() => {
    const updates = getForegroundUpdateController()
    updates.start()
    // Leaving the screen a notification opened releases the reload guard.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") clearNotificationNavigation()
    })
    return () => {
      subscription.remove()
      updates.stop()
    }
  }, [])

  // The native launch check (checkAutomatically ON_LOAD) can download an update
  // on its own; hand it to the controller so it is applied at the next boundary.
  useEffect(() => {
    if (!isUpdatePending) return
    const updates = getForegroundUpdateController()
    if (updates.getState().pendingReload) return
    // checkNow joins a check already in flight (the start check races this
    // effect), so a check that settles without queuing a reload is re-run once.
    void updates
      .checkNow({ force: true })
      .then((ready) => ready || updates.checkNow({ force: true }))
  }, [isUpdatePending])

  return null
}
