import {
  type AppStateStatus,
  createForegroundUpdateController,
  type ForegroundUpdateController,
} from "@lyrolab/mobile-shared/runtime"
import * as Updates from "expo-updates"
import { AppState } from "react-native"

import { recordUnknownError } from "@/firebase"

import { hasPendingNotificationNavigation } from "./reload-guard"

// A notification tap and the AppState "active" event that it causes arrive in
// either order. The reload waits this long so a tap landing just after the
// foreground event can still claim the screen (see reload-guard.ts).
export const RELOAD_GRACE_MS = 800

/** Thrown when a reload is postponed; the controller re-queues it. */
export class ReloadDeferredError extends Error {
  constructor() {
    super("OTA reload deferred: a notification navigation is in progress")
    this.name = "ReloadDeferredError"
  }
}

let controller: ForegroundUpdateController | null = null

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

async function guardedReload(): Promise<void> {
  await wait(RELOAD_GRACE_MS)
  if (hasPendingNotificationNavigation()) {
    // The controller restores `pendingReload` on a rejected reload, so the
    // update is applied at the next background → foreground boundary.
    throw new ReloadDeferredError()
  }
  await Updates.reloadAsync()
}

/**
 * The app's one foreground-update controller (@lyrolab/mobile-shared): checks
 * on start and on every return to the foreground (throttled to one a minute),
 * downloads in the background, and reloads only across a background →
 * foreground boundary that no notification tap is using.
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
      addEventListener: (type, listener) =>
        AppState.addEventListener(type, listener),
    },
    onError: (error, phase) => {
      if (error instanceof ReloadDeferredError) return
      recordUnknownError(error, `ota/${phase}`)
    },
  })
  return controller
}
