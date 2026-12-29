import {
  getInstallationTimeAsync,
  getIosIdForVendorAsync,
} from "expo-application"
import { useEffect, useSyncExternalStore } from "react"
import { Alert, AppState, Platform } from "react-native"

import {
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
  requestNotificationPermission,
  shouldShowNotificationRationale,
} from "@/firebase"
import i18n from "@/i18n"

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
  | "blocked_or_dismissed"

let state: NotificationPermissionState = "unknown"
let inFlight: Promise<NotificationPermissionStatus> | undefined
let latest: Promise<NotificationPermissionStatus> | undefined
let possibleDismissal = false
let cachedInstallId: string | null | undefined
let installIdPromise: Promise<string | null> | undefined
const listeners = new Set<() => void>()

function publish(
  next: NotificationPermissionStatus,
): NotificationPermissionStatus {
  // Android returns the same result for a swipe and a block inherited
  // from Flutter. Offer Settings immediately while allowing a deliberate retry.
  if (next !== "not_determined") possibleDismissal = false
  const display = possibleDismissal ? "blocked_or_dismissed" : next
  if (state !== display) {
    state = display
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

function recordRequest(installId: string | null): void {
  if (!getPermissionRequested()) setPermissionRequested()
  if (installId !== null && getPermissionRequestedInstallId() !== installId) {
    setPermissionRequestedInstallId(installId)
  }
}

async function readPermission() {
  const [raw, installId] = await Promise.all([
    getNotificationPermissionStatus(),
    getCurrentInstallId(),
  ])
  const androidRuntime = Platform.OS === "android" && raw === "not_determined"
  const rationale = androidRuntime && (await shouldShowNotificationRationale())
  // A positive OS signal overrides even a denial stamped by an older build.
  const status: NotificationPermissionStatus =
    androidRuntime && !rationale && isPermissionRequestedForInstall(installId)
      ? "denied"
      : raw
  return { status, installId, rationale }
}

function rememberSettledPermission(
  status: NotificationPermissionStatus,
  installId: string | null,
): void {
  // An existing Android grant (including an upgrade) is evidence that a
  // later switch-off isn't the first request. Never stamp an undecided backup.
  if (Platform.OS === "android" && status === "authorized") {
    recordRequest(installId)
  } else if (
    status !== "not_determined" &&
    getPermissionRequested() &&
    getPermissionRequestedInstallId() === undefined &&
    installId !== null
  ) {
    setPermissionRequestedInstallId(installId)
  }
}

/** Re-read the OS status without prompting, including on foreground. */
export function refreshNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  const read: Promise<NotificationPermissionStatus> = readPermission().then(
    ({ status, installId }) => {
      // Registration also consumes the returned value. A slow read must
      // neither publish nor return an old grant after a newer read or prompt.
      if (latest && latest !== read) return latest
      rememberSettledPermission(status, installId)
      return publish(status)
    },
  )
  latest = read
  return read
}

function confirmNotificationRationale(): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = () => resolve(false)
    Alert.alert(
      i18n.t("notifications.rationale.title"),
      i18n.t("notifications.rationale.message"),
      [
        { text: i18n.t("common.cancel"), style: "cancel", onPress: cancel },
        {
          text: i18n.t("notifications.rationale.continue"),
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: cancel },
    )
  })
}

async function promptIfNeeded(): Promise<NotificationPermissionStatus> {
  let current = await readPermission()
  const { rationale } = current
  if (rationale) {
    if (!(await confirmNotificationRationale())) return "not_determined"
    // The user could have visited Settings while the explanation was open.
    current = await readPermission()
  }
  const { status, installId } = current
  if (status !== "not_determined") {
    rememberSettledPermission(status, installId)
    return status
  }

  const result = await requestNotificationPermission()
  if (Platform.OS === "android" && result === "denied") {
    // RN also reports NEVER_ASK_AGAIN for an empty result (swipe-away).
    // If there was no prior refusal, leave one more deliberate attempt open.
    if (await shouldShowNotificationRationale()) {
      recordRequest(installId)
      return "not_determined"
    }
    if (!rationale && !possibleDismissal) {
      possibleDismissal = true
      return "not_determined"
    }
  }
  possibleDismissal = false
  recordRequest(installId)
  return result
}

/** Only an explicit user action can enter the rationale / system prompt. */
export function promptNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (inFlight) return inFlight
  inFlight = promptIfNeeded()
    .then(publish)
    .finally(() => {
      inFlight = undefined
    })
  latest = inFlight
  return inFlight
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
  latest = undefined
  possibleDismissal = false
  inFlight = undefined
  cachedInstallId = undefined
  installIdPromise = undefined
  listeners.clear()
}
