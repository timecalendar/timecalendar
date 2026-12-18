import {
  getInstallationTimeAsync,
  getIosIdForVendorAsync,
} from "expo-application"
import { useEffect, useSyncExternalStore } from "react"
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

// The OS notification-permission state, shared by the registration owner, the
// post-import opt-in card, and the settings screens. Never prompts on its own:
// the OS dialog is shown only from an explicit user action.

export type NotificationPermissionState =
  | NotificationPermissionStatus
  | "unknown"

let state: NotificationPermissionState = "unknown"
let inFlight: Promise<NotificationPermissionStatus> | undefined
let cachedInstallId: string | null | undefined
let installIdPromise: Promise<string | null> | undefined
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

function isPermissionRequestedForInstall(installId: string | null): boolean {
  if (!getPermissionRequested()) return false
  const storedInstallId = getPermissionRequestedInstallId()
  if (storedInstallId === undefined) {
    // Pre-stamp legacy backup (permissionRequested=true without an install ID):
    // keep an undecided Android permission open so a backup restored onto a
    // replacement phone can still prompt explicitly without falsely showing
    // "Open settings".
    return false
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
    isPermissionRequestedForInstall(installId)
  ) {
    return "denied"
  }
  return raw
}

/** Re-read the OS status (no prompt) and publish it. */
export async function refreshNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  const [raw, installId] = await Promise.all([
    getNotificationPermissionStatus(),
    getCurrentInstallId(),
  ])
  backfillLegacyInstallStamp(raw, installId)
  return publish(resolve(raw, installId))
}

/**
 * Show the OS prompt (deduplicated while one is open) and publish the outcome.
 * Records that the prompt was shown on this install so Android 13+ can tell a
 * refusal apart from an undecided permission on the same device, while a backup
 * restored onto a new phone still reads as undecided.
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
      inFlight = undefined
    })
  inFlight = request
  return request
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
  cachedInstallId = undefined
  installIdPromise = undefined
  listeners.clear()
}
