import {
  crash,
  getCrashlytics,
  log,
  recordError as crashlyticsRecordError,
  setAttributes,
} from "@react-native-firebase/crashlytics"
import {
  deleteToken,
  getAPNSToken,
  getInitialNotification,
  getToken,
  hasPermission,
  isDeviceRegisteredForRemoteMessages,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  requestPermission,
  setAutoInitEnabled,
  setBackgroundMessageHandler,
} from "@react-native-firebase/messaging"
import { requestPermissionsAsync } from "expo-notifications"
import { PermissionsAndroid, Platform, TurboModuleRegistry } from "react-native"

import {
  crashTest,
  disableFcmAndDeleteToken,
  getFcmToken,
  getInitialTap,
  getNotificationPermissionStatus,
  logMessage,
  onFcmTokenRefresh,
  onForegroundMessage,
  onNotificationTap,
  recordError,
  recordUnknownError,
  requestNotificationPermission,
  setBackgroundMessageListener,
  setCrashlyticsAttributes,
  shouldShowNotificationRationale,
} from "@/firebase"

jest.mock("expo-notifications", () => ({
  requestPermissionsAsync: jest.fn(),
}))

// Proof (mirrors the i18n/a11y proof tests): assert the wrapper drives the
// modular SDK with the expected arguments. CI can't assert an event/crash
// *arrives* in the Firebase console, nor that a real push is *received* on a
// device (foreground/background/killed) — that half is manual, on-device, and
// recorded in docs/react-native-migration/inbox/2026-06-17-fcm-push-receive-
// device-verification.md. Here we prove the seam WIRING only.
describe("firebase wrapper", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("forwards logMessage to Crashlytics.log", () => {
    logMessage("hello")

    expect(log).toHaveBeenCalledWith(expect.anything(), "hello")
  })

  it("records an error, with an optional breadcrumb first", () => {
    const error = new Error("boom")
    recordError(error, "while doing X")

    expect(log).toHaveBeenCalledWith(expect.anything(), "while doing X")
    expect(crashlyticsRecordError).toHaveBeenCalledWith(
      expect.anything(),
      error,
    )
  })

  it("records an error without a breadcrumb when no context is given", () => {
    const error = new Error("boom")
    recordError(error)

    expect(log).not.toHaveBeenCalled()
    expect(crashlyticsRecordError).toHaveBeenCalledWith(
      expect.anything(),
      error,
    )
  })

  it("records an Error value as-is under its context breadcrumb", () => {
    const error = new Error("boom")
    recordUnknownError(error, "while doing X")

    expect(log).toHaveBeenCalledWith(expect.anything(), "while doing X")
    expect(crashlyticsRecordError).toHaveBeenCalledWith(
      expect.anything(),
      error,
    )
  })

  it("wraps a non-Error value into Error(String(value)) before recording", () => {
    recordUnknownError("string failure", "while doing Y")

    expect(log).toHaveBeenCalledWith(expect.anything(), "while doing Y")
    expect(crashlyticsRecordError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: "string failure" }),
    )
  })

  it("triggers a native crash via crashTest", () => {
    crashTest()

    expect(getCrashlytics).toHaveBeenCalled()
    expect(crash).toHaveBeenCalled()
  })

  it("forwards a complete string attribute map to Crashlytics", async () => {
    const attributes = {
      otaUpdateId: "update-id",
      otaChannel: "production",
      otaRuntimeVersion: "runtime-version",
      otaCreatedAt: "2026-08-25T12:00:00.000Z",
      otaIsEmbedded: "false",
    }

    await setCrashlyticsAttributes(attributes)

    expect(getCrashlytics).toHaveBeenCalled()
    expect(setAttributes).toHaveBeenCalledWith(expect.anything(), attributes)
  })
})

describe("firebase messaging wrapper", () => {
  const mockGetAPNSToken = getAPNSToken as jest.Mock
  const mockGetToken = getToken as jest.Mock
  const originalOS = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
    mockGetAPNSToken.mockResolvedValue("apns-token")
    mockGetToken.mockResolvedValue("fcm-token")
  })

  afterEach(() => {
    Platform.OS = originalOS
  })

  it("on iOS enables auto-init, registers for remote messages, gets APNS before FCM token", async () => {
    Platform.OS = "ios"

    const token = await getFcmToken()

    expect(setAutoInitEnabled).toHaveBeenCalledWith(expect.anything(), true)
    expect(isDeviceRegisteredForRemoteMessages).toHaveBeenCalled()
    expect(registerDeviceForRemoteMessages).toHaveBeenCalled()
    expect(mockGetAPNSToken).toHaveBeenCalled()
    expect(mockGetToken).toHaveBeenCalled()
    const apnsOrder = mockGetAPNSToken.mock.invocationCallOrder[0]!
    const tokenOrder = mockGetToken.mock.invocationCallOrder[0]!
    expect(apnsOrder).toBeLessThan(tokenOrder)
    expect(token).toBe("fcm-token")
  })

  it("disables auto-init and deletes the local FCM token", async () => {
    await disableFcmAndDeleteToken()

    expect(setAutoInitEnabled).toHaveBeenCalledWith(expect.anything(), false)
    expect(deleteToken).toHaveBeenCalledWith(expect.anything())
  })

  it("on iOS returns null and does not call getToken when APNS is not ready", async () => {
    Platform.OS = "ios"
    mockGetAPNSToken.mockResolvedValue(null)

    const token = await getFcmToken()

    expect(token).toBeNull()
    expect(mockGetToken).not.toHaveBeenCalled()
  })

  it("on Android calls getToken directly with no APNS lookup", async () => {
    Platform.OS = "android"

    const token = await getFcmToken()

    expect(mockGetAPNSToken).not.toHaveBeenCalled()
    expect(mockGetToken).toHaveBeenCalled()
    expect(token).toBe("fcm-token")
  })

  // Regression (G3-M15): a swallowed getToken error looked like "APNs not
  // ready" and the subscription waited forever instead of retrying.
  it("records a getToken error and rejects with it", async () => {
    Platform.OS = "android"
    const error = new Error("token boom")
    mockGetToken.mockRejectedValue(error)

    await expect(getFcmToken()).rejects.toBe(error)

    expect(crashlyticsRecordError).toHaveBeenCalledWith(
      expect.anything(),
      error,
    )
  })

  it("subscribes to foreground messages and returns the unsubscribe", () => {
    const unsubscribe = jest.fn()
    ;(onMessage as jest.Mock).mockReturnValue(unsubscribe)
    const handler = jest.fn()

    const result = onForegroundMessage(handler)

    expect(onMessage).toHaveBeenCalledWith(expect.anything(), handler)
    expect(result).toBe(unsubscribe)
  })

  it("subscribes to the background notification tap and returns the unsubscribe", () => {
    const unsubscribe = jest.fn()
    ;(onNotificationOpenedApp as jest.Mock).mockReturnValue(unsubscribe)
    const handler = jest.fn()

    const result = onNotificationTap(handler)

    expect(onNotificationOpenedApp).toHaveBeenCalledWith(
      expect.anything(),
      handler,
    )
    expect(result).toBe(unsubscribe)
  })

  it("reads the cold-start initial notification through messaging", async () => {
    const message = { data: { action: "calendar_changed" } }
    ;(getInitialNotification as jest.Mock).mockResolvedValue(message)

    const result = await getInitialTap()

    expect(getInitialNotification).toHaveBeenCalledWith(expect.anything())
    expect(result).toBe(message)
  })

  it("subscribes to token refresh and returns the unsubscribe", () => {
    const unsubscribe = jest.fn()
    ;(onTokenRefresh as jest.Mock).mockReturnValue(unsubscribe)
    const handler = jest.fn()

    const result = onFcmTokenRefresh(handler)

    expect(onTokenRefresh).toHaveBeenCalledWith(expect.anything(), handler)
    expect(result).toBe(unsubscribe)
  })

  it("sets no background handler when it is imported", () => {
    jest.isolateModules(() => {
      const messaging = jest.requireMock<
        typeof import("@react-native-firebase/messaging")
      >("@react-native-firebase/messaging")
      jest.requireActual("@/firebase")
      expect(messaging.setBackgroundMessageHandler).not.toHaveBeenCalled()
    })
  })

  it("sets the background handler when asked", () => {
    const handler = jest.fn(() => Promise.resolve())
    setBackgroundMessageListener(handler)
    expect(setBackgroundMessageHandler).toHaveBeenCalledWith(
      expect.anything(),
      handler,
    )
  })
})

describe("notification permission status", () => {
  const mockHasPermission = hasPermission as jest.Mock
  const mockRequestPermission = requestPermission as jest.Mock
  const originalOS = Platform.OS
  const originalVersion = Platform.Version
  let check: jest.SpyInstance
  let request: jest.SpyInstance

  function setPlatform(os: typeof Platform.OS, version: number | string) {
    Platform.OS = os
    Object.defineProperty(Platform, "Version", {
      configurable: true,
      get: () => version,
    })
  }

  beforeEach(() => {
    jest.clearAllMocks()
    check = jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(false)
    request = jest
      .spyOn(PermissionsAndroid, "request")
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED)
  })

  afterEach(() => {
    check.mockRestore()
    request.mockRestore()
    setPlatform(originalOS, originalVersion)
  })

  it.each([
    [-1, "not_determined"],
    [0, "denied"],
    [1, "authorized"],
    [2, "authorized"],
    [3, "authorized"],
  ])("maps iOS authorization %i to %s without prompting", async (raw, out) => {
    setPlatform("ios", "18.0")
    mockHasPermission.mockResolvedValueOnce(raw)

    await expect(getNotificationPermissionStatus()).resolves.toBe(out)

    expect(mockRequestPermission).not.toHaveBeenCalled()
    expect(requestPermissionsAsync).not.toHaveBeenCalled()
    expect(check).not.toHaveBeenCalled()
  })

  it.each([
    [-1, "not_determined"],
    [0, "denied"],
    [1, "authorized"],
    [2, "authorized"],
    [3, "authorized"],
  ])(
    "asks only for local iOS permission and reads %i as %s",
    async (raw, out) => {
      setPlatform("ios", "18.0")
      mockHasPermission.mockResolvedValueOnce(raw)

      await expect(requestNotificationPermission()).resolves.toBe(out)

      expect(requestPermissionsAsync).toHaveBeenCalledTimes(1)
      expect(mockRequestPermission).not.toHaveBeenCalled()
      expect(registerDeviceForRemoteMessages).not.toHaveBeenCalled()
      expect(setAutoInitEnabled).not.toHaveBeenCalled()
      expect(getAPNSToken).not.toHaveBeenCalled()
      expect(getToken).not.toHaveBeenCalled()
    },
  )

  it("reads the Android 13+ rationale through the public native registry without prompting", async () => {
    setPlatform("android", 33)
    const shouldShowRequestPermissionRationale = jest
      .fn()
      .mockResolvedValue(true)
    const permissions = {
      getConstants: () => ({}),
      shouldShowRequestPermissionRationale,
    }
    const get = jest
      .spyOn(TurboModuleRegistry, "get")
      .mockReturnValueOnce(permissions)
    try {
      await expect(shouldShowNotificationRationale()).resolves.toBe(true)
      expect(get).toHaveBeenCalledWith("PermissionsAndroid")
      expect(shouldShowRequestPermissionRationale).toHaveBeenCalledWith(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      )
      expect(request).not.toHaveBeenCalled()
    } finally {
      get.mockRestore()
    }
  })

  it("does not consult the native rationale before Android 13 or on iOS", async () => {
    const get = jest.spyOn(TurboModuleRegistry, "get")
    try {
      setPlatform("ios", "18.0")
      await expect(shouldShowNotificationRationale()).resolves.toBe(false)
      setPlatform("android", 32)
      await expect(shouldShowNotificationRationale()).resolves.toBe(false)
      expect(get).not.toHaveBeenCalledWith("PermissionsAndroid")
    } finally {
      get.mockRestore()
    }
  })

  it("reads enabled Android notifications as authorized", async () => {
    setPlatform("android", 34)
    mockHasPermission.mockResolvedValueOnce(1)

    await expect(getNotificationPermissionStatus()).resolves.toBe("authorized")
    expect(check).not.toHaveBeenCalled()
  })

  it("reads an ungranted Android 13+ runtime permission as undecided", async () => {
    setPlatform("android", 33)
    mockHasPermission.mockResolvedValueOnce(0)

    await expect(getNotificationPermissionStatus()).resolves.toBe(
      "not_determined",
    )
    expect(check).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    )
  })

  it("reads a granted permission with notifications off as denied", async () => {
    setPlatform("android", 34)
    mockHasPermission.mockResolvedValueOnce(0)
    check.mockResolvedValueOnce(true)

    await expect(getNotificationPermissionStatus()).resolves.toBe("denied")
  })

  it("reads notifications off before Android 13 as denied", async () => {
    setPlatform("android", 32)
    mockHasPermission.mockResolvedValueOnce(0)

    await expect(getNotificationPermissionStatus()).resolves.toBe("denied")
    expect(check).not.toHaveBeenCalled()
  })

  it("requests POST_NOTIFICATIONS on Android 13+ and re-reads the result", async () => {
    setPlatform("android", 33)
    mockHasPermission.mockResolvedValueOnce(1)

    await expect(requestNotificationPermission()).resolves.toBe("authorized")

    expect(request).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    )
    expect(mockRequestPermission).not.toHaveBeenCalled()
    expect(requestPermissionsAsync).not.toHaveBeenCalled()
    expect(setAutoInitEnabled).not.toHaveBeenCalled()
    expect(getToken).not.toHaveBeenCalled()
  })

  it.each([
    [PermissionsAndroid.RESULTS.DENIED, "not_determined"],
    [PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN, "denied"],
  ])("maps Android %s to %s", async (answer, expected) => {
    setPlatform("android", 34)
    request.mockResolvedValueOnce(answer)

    await expect(requestNotificationPermission()).resolves.toBe(expected)
    expect(mockHasPermission).not.toHaveBeenCalled()
  })

  it("never prompts before Android 13 (no runtime permission)", async () => {
    setPlatform("android", 31)
    mockHasPermission.mockResolvedValueOnce(0)

    await expect(requestNotificationPermission()).resolves.toBe("denied")
    expect(request).not.toHaveBeenCalled()
  })
})
