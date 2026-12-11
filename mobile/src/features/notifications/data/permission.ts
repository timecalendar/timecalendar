import {
  getInstallationTimeAsync,
  getIosIdForVendorAsync,
} from "expo-application"
import { useSyncExternalStore } from "react"
import { AppState, Platform } from "react-native"

import {
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
  requestNotificationPermission,
} from "@/firebase"

import {
  getPermissionRequested,
  getPermissionRequestedInstallId,
  setPermissionRequested,
  setPermissionRequestedInstallId,
} from "./prefs"

// The OS notification-permission state, shared by the registration owner and
// the settings screen. Never prompts on its own: the prompt is reserved for a
// moment the user understands (a calendar exists and notifications are on, or an
// explicit settings action), with no cold prompt on the Welcome screen.

export type NotificationPermissionState =
  | NotificationPermissionStatus
  | "unknown"

let state: NotificationPermissionState = "unknown"
let inFlight: Promise<NotificationPermissionStatus> | undefined
let cachedInstallId: string | null | undefined
let installIdPromise: Promise<string | null> | undefined
let appStateSubscription: { remove(): void } | undefined
let lastAppState = AppState.currentState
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

function toEpochMs(value: unknown): number | null {
  const ms = value instanceof Date ? value.getTime() : Number(value)
  return Number.isFinite(ms) ? ms : null
}

// Identifies the current app installation so a backed-up MMKV
// `permissionRequested` flag restored onto a replacement phone (or a reinstall)
// does not block prompting for OS notification permission on the new device.
// Android: PackageInfo.firstInstallTime changes on restore and reinstall, stays
// constant across in-place updates. iOS: identifierForVendor changes on device
// replacement and uninstall/reinstall, stays constant across updates.
function getCurrentInstallId(): Promise<string | null> {
  if (cachedInstallId !== undefined && cachedInstallId !== null) {
    return Promise.resolve(cachedInstallId)
  }
  if (installIdPromise !== undefined) return installIdPromise

  const lookup = (async (): Promise<string | null> => {
    try {
      if (Platform.OS === "ios") {
        const id = await getIosIdForVendorAsync()
        return id ? `ios:${id}` : null
      }
      if (Platform.OS === "android") {
        const firstMs = toEpochMs(await getInstallationTimeAsync())
        return firstMs !== null ? `android:${firstMs}` : null
      }
      return null
    } catch {
      return null
    }
  })()

  installIdPromise = lookup
    .then((resolved) => {
      if (resolved !== null) cachedInstallId = resolved
      return resolved
    })
    .finally(() => {
      installIdPromise = undefined
    })

  return installIdPromise
}

function isPermissionRequestedForInstall(
  raw: NotificationPermissionStatus,
  installId: string | null,
): boolean {
  if (!getPermissionRequested()) return false
  const storedInstallId = getPermissionRequestedInstallId()
  if (storedInstallId === undefined) {
    // Pre-stamp legacy backup (permissionRequested=true without an install ID):
    // when the OS still reports not_determined, keep the install eligible for
    // one prompt so a backup created before install-scoped stamps works cleanly
    // on a replacement phone even if the store auto-updated the app before
    // first launch. On Android 13+, a previously permanent refusal is a silent
    // no-op from PermissionsAndroid.request and stamps this install immediately.
    return raw !== "not_determined"
  }
  if (installId === null) return true
  return storedInstallId === installId
}

// Upgrade backfill: stamp an existing pre-stamp install only when the OS
// permission is already settled on this device (authorized or denied), never
// while not_determined, so a future phone replacement sees a mismatch.
function backfillLegacyInstallStamp(
  raw: NotificationPermissionStatus,
  installId: string | null,
): void {
  if (
    installId !== null &&
    raw !== "not_determined" &&
    getPermissionRequested() &&
    getPermissionRequestedInstallId() === undefined
  ) {
    setPermissionRequestedInstallId(installId)
  }
}

// Android 13+ reports "never asked" and "refused" alike (not_determined at the
// seam); once we asked on this install, an ungranted permission is a refusal
// that system settings must undo. iOS reports not_determined authoritatively.
function resolve(
  raw: NotificationPermissionStatus,
  installId: string | null,
): NotificationPermissionStatus {
  if (
    raw === "not_determined" &&
    Platform.OS === "android" &&
    isPermissionRequestedForInstall(raw, installId)
  ) {
    return "denied"
  }
  return raw
}

/** Re-read the OS status (no prompt) and publish it. */
export function refreshNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  const request = Promise.all([
    getNotificationPermissionStatus(),
    getCurrentInstallId(),
  ])
    .then(([raw, installId]) => {
      backfillLegacyInstallStamp(raw, installId)
      return publish(resolve(raw, installId))
    })
    .finally(() => {
      if (inFlight === request) inFlight = undefined
    })
  inFlight = request
  return request
}

/**
 * Show the OS prompt (deduplicated while one is open) and publish the outcome.
 * Records that the prompt was shown on this install so the automatic path never
 * repeats it on the same device, while a backup restored onto a new phone still
 * prompts cleanly.
 */
export function promptNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  setPermissionRequested()
  if (cachedInstallId !== undefined && cachedInstallId !== null) {
    setPermissionRequestedInstallId(cachedInstallId)
  }
  const request = Promise.all([
    requestNotificationPermission(),
    getCurrentInstallId(),
  ])
    .then(([status, installId]) => {
      if (installId !== null) {
        setPermissionRequestedInstallId(installId)
      }
      return publish(resolve(status, installId))
    })
    .finally(() => {
      if (inFlight === request) inFlight = undefined
    })
  inFlight = request
  return request
}

/**
 * The automatic path: refresh, and prompt only when the status is still open,
 * the caller says the moment is right, and we never prompted on this install.
 */
export async function ensureNotificationPermission(
  mayPrompt: boolean,
): Promise<NotificationPermissionStatus> {
  const [status, installId] = await Promise.all([
    refreshNotificationPermission(),
    getCurrentInstallId(),
  ])
  // Defer automatic prompting while the install ID is unavailable so the first
  // automatic request is always stamped and cannot prompt twice after recovery.
  if (
    status !== "not_determined" ||
    !mayPrompt ||
    installId === null ||
    isPermissionRequestedForInstall(status, installId)
  ) {
    return status
  }
  return promptNotificationPermission()
}

function subscribe(listener: () => void): () => void {
  const first = listeners.size === 0
  listeners.add(listener)
  if (first) {
    lastAppState = AppState.currentState
    void refreshNotificationPermission().catch(() => {})
    appStateSubscription = AppState.addEventListener("change", (next) => {
      const returningFromBackground = lastAppState === "background"
      lastAppState = next
      if (returningFromBackground && next === "active") {
        void refreshNotificationPermission().catch(() => {})
      }
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      appStateSubscription?.remove()
      appStateSubscription = undefined
    }
  }
}

const getSnapshot = (): NotificationPermissionState => state

/**
 * The current OS permission state, checked on mount and again whenever the app
 * returns from the background (the user may come back from the system settings).
 * All mounted callers share one AppState listener and deduplicated IPC reads.
 */
export function useNotificationPermissionStatus(): NotificationPermissionState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Test-only: forget the published state between cases. */
export function resetNotificationPermissionState(): void {
  state = "unknown"
  inFlight = undefined
  cachedInstallId = undefined
  installIdPromise = undefined
  appStateSubscription?.remove()
  appStateSubscription = undefined
  lastAppState = AppState.currentState
  listeners.clear()
}
