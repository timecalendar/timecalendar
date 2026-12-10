import { useEffect, useSyncExternalStore } from "react"
import { AppState, Platform } from "react-native"

import {
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
  requestNotificationPermission,
} from "@/firebase"

import { getPermissionRequested, setPermissionRequested } from "./prefs"

// The OS notification-permission state, shared by the registration owner and
// the settings screen. Never prompts on its own: the prompt is reserved for a
// moment the user understands (a calendar exists and notifications are on, or an
// explicit settings action) — no cold prompt on the Welcome screen.

export type NotificationPermissionState =
  | NotificationPermissionStatus
  | "unknown"

let state: NotificationPermissionState = "unknown"
let inFlight: Promise<NotificationPermissionStatus> | undefined
const listeners = new Set<() => void>()

function publish(
  next: NotificationPermissionStatus,
): NotificationPermissionStatus {
  if (state !== next) {
    state = next
    for (const listener of listeners) listener()
  }
  return next
}

// Android 13+ reports "never asked" and "refused" alike (not_determined at the
// seam); once we asked, an ungranted permission is a refusal the settings must
// undo. iOS reports not_determined authoritatively.
function resolve(
  raw: NotificationPermissionStatus,
): NotificationPermissionStatus {
  if (
    raw === "not_determined" &&
    Platform.OS === "android" &&
    getPermissionRequested()
  ) {
    return "denied"
  }
  return raw
}

/** Re-read the OS status (no prompt) and publish it. */
export async function refreshNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  return publish(resolve(await getNotificationPermissionStatus()))
}

/**
 * Show the OS prompt (deduplicated while one is open) and publish the outcome.
 * Records that the prompt was shown so the automatic path never repeats it.
 */
export function promptNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  setPermissionRequested()
  const request = requestNotificationPermission()
    .then((status) => publish(resolve(status)))
    .finally(() => {
      inFlight = undefined
    })
  inFlight = request
  return request
}

/**
 * The automatic path: refresh, and prompt only when the status is still open,
 * the caller says the moment is right, and we never prompted before.
 */
export async function ensureNotificationPermission(
  mayPrompt: boolean,
): Promise<NotificationPermissionStatus> {
  const status = await refreshNotificationPermission()
  if (status !== "not_determined" || !mayPrompt || getPermissionRequested()) {
    return status
  }
  return promptNotificationPermission()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getSnapshot = (): NotificationPermissionState => state

/**
 * The current OS permission state, checked on mount and again whenever the app
 * returns to the foreground (the user may come back from the system settings).
 */
export function useNotificationPermissionStatus(): NotificationPermissionState {
  useEffect(() => {
    void refreshNotificationPermission().catch(() => {})
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active")
        void refreshNotificationPermission().catch(() => {})
    })
    return () => subscription.remove()
  }, [])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Test-only: forget the published state between cases. */
export function resetNotificationPermissionState(): void {
  state = "unknown"
  inFlight = undefined
  listeners.clear()
}
