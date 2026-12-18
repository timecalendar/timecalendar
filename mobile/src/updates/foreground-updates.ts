import {
  type AppStateStatus,
  createForegroundUpdateController,
  type ForegroundUpdateController,
} from "@lyrolab/mobile-shared/runtime"
import * as Updates from "expo-updates"
import { AppState } from "react-native"

import { recordUnknownError } from "@/firebase"

import {
  hasActiveReloadHold,
  hasPendingNotificationNavigation,
} from "./reload-guard"

// A notification tap and the AppState "active" event that it causes arrive in
// either order. The reload waits this long so a tap landing just after the
// foreground event can still claim the screen (see reload-guard.ts).
export const RELOAD_GRACE_MS = 800

// Android has no AppState "inactive" state: transient system overlays (runtime
// permission dialogs, in-app browsers, Settings round-trips) fire onPause →
// "background" and onResume → "active". Require a real background stay before
// silently reloading the JS bundle so a quick system dialog never drops the
// user's current screen.
export const MIN_BACKGROUND_DURATION_MS = 30_000

/** Thrown when a reload is postponed; the controller re-queues it. */
export class ReloadDeferredError extends Error {
  constructor(
    message = "OTA reload deferred: a notification navigation is in progress",
  ) {
    super(message)
    this.name = "ReloadDeferredError"
  }
}

let controller: ForegroundUpdateController | null = null
let backgroundedAt: number | null = null
let lastBackgroundDurationMs: number | null = null
let lifecycleGeneration = 0

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

async function guardedReload(): Promise<void> {
  if (
    lastBackgroundDurationMs === null ||
    lastBackgroundDurationMs < MIN_BACKGROUND_DURATION_MS
  ) {
    throw new ReloadDeferredError(
      "OTA reload deferred: background pause was shorter than the reload minimum",
    )
  }
  if (hasActiveReloadHold()) {
    throw new ReloadDeferredError(
      "OTA reload deferred: an interactive flow is holding reloads",
    )
  }
  const generation = lifecycleGeneration
  await wait(RELOAD_GRACE_MS)
  if (
    lifecycleGeneration !== generation ||
    hasPendingNotificationNavigation() ||
    hasActiveReloadHold()
  ) {
    // The controller restores `pendingReload` on a rejected reload, so the
    // update is applied at the next background → foreground boundary.
    throw new ReloadDeferredError()
  }
  await Updates.reloadAsync()
}

/**
 * The app's one foreground-update controller (@lyrolab/mobile-shared): checks
 * on start and on every return to the foreground (throttled to one a minute),
 * downloads in the background, and reloads only across a real background →
 * foreground boundary that no notification tap or interactive flow is using.
 */
export function getForegroundUpdateController(): ForegroundUpdateController {
  controller ??= createForegroundUpdateController({
    updates: {
      isEnabled: Updates.isEnabled,
      checkForUpdateAsync: () => Updates.checkForUpdateAsync(),
      fetchUpdateAsync: () => Updates.fetchUpdateAsync(),
      reloadAsync: guardedReload,
    },
    appState: {
      // Typed `?string` by React Native; null before the first native read.
      get currentState() {
        return (AppState.currentState ?? "unknown") as AppStateStatus
      },
      addEventListener: (type, listener) => {
        if (AppState.currentState === "background" && backgroundedAt === null) {
          backgroundedAt = Date.now()
        }
        const subscription = AppState.addEventListener(type, (nextState) => {
          lifecycleGeneration += 1
          if (nextState === "background") {
            if (backgroundedAt === null) {
              backgroundedAt = Date.now()
            }
          } else if (nextState === "active") {
            lastBackgroundDurationMs =
              backgroundedAt === null
                ? null
                : Math.max(0, Date.now() - backgroundedAt)
            backgroundedAt = null
          }
          listener(nextState)
        })
        return {
          remove: () => {
            lifecycleGeneration += 1
            backgroundedAt = null
            lastBackgroundDurationMs = null
            subscription.remove()
          },
        }
      },
    },
    onError: (error, phase) => {
      if (error instanceof ReloadDeferredError) return
      recordUnknownError(error, `ota/${phase}`)
    },
  })
  return controller
}
