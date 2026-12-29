import {
  crash,
  getCrashlytics,
  log,
  recordError as crashlyticsRecordError,
  setAttributes,
} from "@react-native-firebase/crashlytics"
import {
  AuthorizationStatus,
  deleteToken,
  getAPNSToken,
  getInitialNotification,
  getMessaging,
  getToken,
  hasPermission,
  isDeviceRegisteredForRemoteMessages,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  type RemoteMessage,
  setAutoInitEnabled,
  setBackgroundMessageHandler,
} from "@react-native-firebase/messaging"
import type * as Notifications from "expo-notifications"
import {
  PermissionsAndroid,
  Platform,
  type TurboModule,
  TurboModuleRegistry,
} from "react-native"

// Re-export the wire message type so call sites (the tap-routing dispatcher)
// type their handlers without reaching the native module directly.
export type { RemoteMessage }

// Thin seam over @react-native-firebase's modular API — the single place the
// app touches Firebase, so the SDK is swappable and call sites stay decoupled.
// There is no startup init to run for Crashlytics: the native default app
// auto-initializes from the google-services.json / GoogleService-Info.plist
// baked in at build time, and Crashlytics installs the global JS exception
// handler natively. Messaging auto-init is disabled in firebase.json so no FCM
// token is minted before remote opt-in. Helpers resolve their native instances
// lazily so importing this file never touches native modules.

/** Append a message to the current Crashlytics session log (breadcrumb). */
export function logMessage(message: string): void {
  log(getCrashlytics(), message)
}

/** Record a caught error to Crashlytics, optionally with a breadcrumb first. */
export function recordError(error: Error, context?: string): void {
  const crashlytics = getCrashlytics()
  if (context !== undefined) {
    log(crashlytics, context)
  }
  crashlyticsRecordError(crashlytics, error)
}

/**
 * Record a caught value of unknown type under a context breadcrumb. Normalizes a
 * non-Error throw to `new Error(String(value))` before delegating to recordError
 * — the single home for the `error instanceof Error ? … : …` narrowing every
 * write catch-block used to hand-inline (see docs review R-1). `catch (error)`
 * gives `unknown`, so this is what call sites reach for.
 */
export function recordUnknownError(error: unknown, context: string): void {
  recordError(
    error instanceof Error ? error : new Error(String(error)),
    context,
  )
}

/** Attach string-only diagnostic context to the current Crashlytics runtime. */
export async function setCrashlyticsAttributes(
  attributes: Record<string, string>,
): Promise<void> {
  await setAttributes(getCrashlytics(), attributes)
}

/** Force a native crash — the step-8 end-to-end Crashlytics verification. */
export function crashTest(): void {
  crash(getCrashlytics())
}

// --- Cloud Messaging (FCM push receive, ADR 026) ----------------------------
// Mirrors the Flutter modules/firebase/services/notification/notification.dart.
// Receive + seam only — token-to-backend registration, prefs UI, tap-routing,
// and local reminders are Ships B/C/D.

/**
 * The OS notification authorization, normalized across platforms:
 * - `authorized`: notifications can be displayed (iOS authorized / provisional /
 *   ephemeral; Android `areNotificationsEnabled()`).
 * - `denied`: the user (or the system) turned them off — only the system
 *   settings can turn them back on.
 * - `not_determined`: the system prompt can still be shown. iOS reports this
 *   authoritatively. On Android 13+ the OS cannot tell "never asked" from
 *   "refused", so an ungranted POST_NOTIFICATIONS reads as `not_determined`; the
 *   caller combines the OS rationale signal with the installation record.
 */
export type NotificationPermissionStatus =
  | "authorized"
  | "denied"
  | "not_determined"

// Android 13 (API 33) introduced the POST_NOTIFICATIONS runtime permission.
const ANDROID_RUNTIME_PERMISSION_API = 33

function isAndroidRuntimePermission(): boolean {
  return (
    Platform.OS === "android" &&
    typeof Platform.Version === "number" &&
    Platform.Version >= ANDROID_RUNTIME_PERMISSION_API
  )
}

function fromAuthorizationStatus(status: number): NotificationPermissionStatus {
  if (status === AuthorizationStatus.NOT_DETERMINED) return "not_determined"
  if (status === AuthorizationStatus.DENIED) return "denied"
  return "authorized"
}

/** Read the OS notification authorization without ever prompting. */
export async function getNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  // iOS: UNUserNotificationCenter status. Android (all API levels):
  // NotificationManagerCompat.areNotificationsEnabled() → 1 / 0.
  const status = fromAuthorizationStatus(await hasPermission(getMessaging()))
  if (status !== "denied" || !isAndroidRuntimePermission()) return status
  // Android 13+: notifications off + the runtime permission never granted means
  // the prompt may still be available; a granted permission with notifications
  // off is a settings-level switch-off (denied).
  const granted = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  )
  return granted ? "denied" : "not_determined"
}

interface AndroidPermissionsModule extends TurboModule {
  shouldShowRequestPermissionRationale(permission: string): Promise<boolean>
}

/** Android exposes this on the native module, but not the JS wrapper. */
export async function shouldShowNotificationRationale(): Promise<boolean> {
  if (!isAndroidRuntimePermission()) return false
  const permissions =
    TurboModuleRegistry.get<AndroidPermissionsModule>("PermissionsAndroid")
  if (!permissions) return false
  return permissions.shouldShowRequestPermissionRationale(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  )
}

/** Request display permission only. Remote registration belongs to getFcmToken. */
export async function requestNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (Platform.OS === "ios") {
    // RNFB requestPermission also registers for APNS, even for local reminders.
    // Keep Expo's token listeners out of headless Firebase startup.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const notifications: typeof Notifications = require("expo-notifications")
    await notifications.requestPermissionsAsync()
  } else if (isAndroidRuntimePermission()) {
    // RN's built-in rationale proceeds even on Cancel. The caller handles it.
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    )
    if (result === PermissionsAndroid.RESULTS.DENIED) return "not_determined"
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return "denied"
  }
  // Same authoritative read as on foreground, including provisional iOS grants.
  return fromAuthorizationStatus(await hasPermission(getMessaging()))
}

/**
 * Resolve the FCM token, or null if registration is not ready yet. On iOS the
 * APNS token MUST be vended before the FCM token — calling `getToken` first
 * races and can error — so we fetch `getAPNSToken` first and return null when
 * APNS is not ready (the caller retries, bounded, and again on foreground or
 * when the network returns). Parity with Flutter `getFcmToken`.
 *
 * A `getToken` failure is NOT "not ready": it is recorded and REJECTS, so the
 * caller treats it as a failure with its retry backoff instead of waiting for a
 * token refresh that may never come (G3-M15).
 */
export async function getFcmToken(): Promise<string | null> {
  const messaging = getMessaging()
  await setAutoInitEnabled(messaging, true)
  if (Platform.OS === "ios") {
    if (!isDeviceRegisteredForRemoteMessages(messaging)) {
      await registerDeviceForRemoteMessages(messaging)
    }
    const apnsToken = await getAPNSToken(messaging)
    if (apnsToken == null) {
      return null
    }
  }
  try {
    return await getToken(messaging)
  } catch (error) {
    recordError(error as Error, "getFcmToken")
    throw error
  }
}

/**
 * Disable FCM auto-init immediately (even offline) so no new token is minted
 * while a revocation or opt-out is draining.
 */
export async function disableFcmAutoInit(): Promise<void> {
  await setAutoInitEnabled(getMessaging(), false)
}

/**
 * Stop FCM from minting future tokens and revoke the local device token.
 * Called when notification permission is revoked or the user disables push
 * notifications so no FCM token persists on-device.
 */
export async function disableFcmAndDeleteToken(): Promise<void> {
  const messaging = getMessaging()
  await setAutoInitEnabled(messaging, false)
  await deleteToken(messaging)
}

/** Subscribe to foreground messages; returns the unsubscribe function. */
export function onForegroundMessage(
  handler: (message: RemoteMessage) => void,
): () => void {
  return onMessage(getMessaging(), handler)
}

/**
 * Subscribe to a notification TAP that opens the app from the background (not a
 * cold start); returns the unsubscribe function. The killed/cold-start tap is
 * `getInitialNotification` instead (a one-shot at launch). Tap-routing, Ship C.
 */
export function onNotificationTap(
  handler: (message: RemoteMessage) => void,
): () => void {
  return onNotificationOpenedApp(getMessaging(), handler)
}

/**
 * The notification that cold-started the app from a killed state, or null if the
 * app was opened any other way. A one-shot read at launch (the background-tap
 * path is `onNotificationTap`). Tap-routing, Ship C.
 */
export function getInitialTap(): Promise<RemoteMessage | null> {
  return getInitialNotification(getMessaging())
}

/** Subscribe to FCM token refreshes; returns the unsubscribe function. */
export function onFcmTokenRefresh(
  handler: (token: string) => void,
): () => void {
  return onTokenRefresh(getMessaging(), handler)
}

/**
 * Set the handler of the messages that arrive in the background. RNFB drops them
 * when it is set late, so only the entry file of the app does it (ADR 026).
 */
export function setBackgroundMessageListener(
  handler: (message: RemoteMessage) => Promise<void>,
): void {
  setBackgroundMessageHandler(getMessaging(), handler)
}
