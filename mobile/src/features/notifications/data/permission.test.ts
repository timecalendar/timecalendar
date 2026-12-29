import { act, renderHook } from "@testing-library/react-native"
import {
  getInstallationTimeAsync,
  getIosIdForVendorAsync,
} from "expo-application"
import { Alert, AppState, type AppStateStatus, Platform } from "react-native"

import {
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
  requestNotificationPermission,
  shouldShowNotificationRationale,
} from "@/firebase"
import i18n from "@/i18n"

import {
  promptNotificationPermission,
  refreshNotificationPermission,
  resetNotificationPermissionState,
  useNotificationPermissionStatus,
} from "./permission"
import {
  getPermissionRequested,
  getPermissionRequestedInstallId,
  setPermissionRequested,
  setPermissionRequestedInstallId,
} from "./prefs"

jest.mock("expo-application", () => ({
  getInstallationTimeAsync: jest.fn(),
  getIosIdForVendorAsync: jest.fn(),
}))
jest.mock("@/firebase", () => ({
  getNotificationPermissionStatus: jest.fn(),
  requestNotificationPermission: jest.fn(),
  shouldShowNotificationRationale: jest.fn(),
}))
jest.mock("./prefs", () => ({
  getPermissionRequested: jest.fn(),
  getPermissionRequestedInstallId: jest.fn(),
  setPermissionRequested: jest.fn(),
  setPermissionRequestedInstallId: jest.fn(),
}))

const mockInstallTime = jest.mocked(getInstallationTimeAsync)
const mockIosVendorId = jest.mocked(getIosIdForVendorAsync)
const mockStatus = jest.mocked(getNotificationPermissionStatus)
const mockRationale = jest.mocked(shouldShowNotificationRationale)
const mockRequest = jest.mocked(requestNotificationPermission)
const mockRequested = jest.mocked(getPermissionRequested)
const mockRequestedInstallId = jest.mocked(getPermissionRequestedInstallId)
const mockSetRequested = jest.mocked(setPermissionRequested)
const mockSetRequestedInstallId = jest.mocked(setPermissionRequestedInstallId)
let requested = false
let requestedInstallId: string | undefined

beforeEach(() => {
  jest.clearAllMocks()
  resetNotificationPermissionState()
  requested = false
  requestedInstallId = undefined
  mockRequested.mockImplementation(() => requested)
  mockRequestedInstallId.mockImplementation(() => requestedInstallId)
  mockSetRequested.mockImplementation(() => {
    requested = true
  })
  mockSetRequestedInstallId.mockImplementation((installId) => {
    requestedInstallId = installId
  })
  mockInstallTime.mockResolvedValue(new Date(1_700_000_000_000))
  mockIosVendorId.mockResolvedValue("ios-device-a")
  mockStatus.mockResolvedValue("not_determined")
  mockRationale.mockResolvedValue(false)
  mockRequest.mockResolvedValue("authorized")
  jest.spyOn(Alert, "alert").mockImplementation(() => {})
})

afterEach(() => {
  jest.mocked(Alert.alert).mockRestore()
})

describe("on iOS", () => {
  let os: ReturnType<typeof jest.replaceProperty> | undefined
  beforeEach(() => {
    os = jest.replaceProperty(Platform, "OS", "ios")
  })
  afterEach(() => os?.restore())

  it("refreshes status without prompting", async () => {
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).not.toHaveBeenCalled()
    expect(mockSetRequested).not.toHaveBeenCalled()
  })

  it("stamps the install ID when an explicit prompt runs", async () => {
    await expect(promptNotificationPermission()).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(mockSetRequested).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("ios:ios-device-a")
  })

  it("backfills the install stamp on upgrade when OS permission is already settled", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("authorized")

    await expect(refreshNotificationPermission()).resolves.toBe("authorized")
    expect(requestedInstallId).toBe("ios:ios-device-a")
  })

  it("does not stamp a legacy pre-stamp backup while permission is still undecided", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("not_determined")
    mockIosVendorId.mockResolvedValue("ios-device-b")

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(requestedInstallId).toBeUndefined()
  })

  it("lets an explicit action prompt again and dedupes concurrent prompts", async () => {
    requested = true
    requestedInstallId = "ios:ios-device-a"
    let answer!: (status: NotificationPermissionStatus) => void
    mockRequest.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    const first = promptNotificationPermission()
    const second = promptNotificationPermission()
    const refresh = refreshNotificationPermission()
    answer("denied")
    await expect(Promise.all([first, second, refresh])).resolves.toEqual([
      "denied",
      "denied",
      "denied",
    ])
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(mockStatus).toHaveBeenCalledTimes(1)
    expect(Alert.alert).not.toHaveBeenCalled()
    expect(mockRationale).not.toHaveBeenCalled()
  })

  it.each(["authorized", "denied"] as const)(
    "rechecks before a deliberate action and skips the prompt when already %s",
    async (status) => {
      await refreshNotificationPermission()
      mockStatus.mockResolvedValue(status)
      await expect(promptNotificationPermission()).resolves.toBe(status)
      expect(mockRequest).not.toHaveBeenCalled()
      expect(mockSetRequested).not.toHaveBeenCalled()
      expect(Alert.alert).not.toHaveBeenCalled()
    },
  )

  it("keeps not_determined authoritative even after asking", async () => {
    requested = true
    requestedInstallId = "ios:ios-device-a"
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
  })
})

describe("on Android", () => {
  let os: ReturnType<typeof jest.replaceProperty> | undefined
  beforeEach(() => {
    os = jest.replaceProperty(Platform, "OS", "android")
  })
  afterEach(() => os?.restore())

  it("reads an ungranted permission as undecided before asking", async () => {
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
  })

  it("reads an ungranted permission as denied once asked on the same install", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    await expect(refreshNotificationPermission()).resolves.toBe("denied")
  })

  it("treats a backup restored onto a new Android install as undecided until explicitly prompted", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    mockInstallTime.mockResolvedValue(new Date(1_800_000_000_000))

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    await expect(promptNotificationPermission()).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("android:1800000000000")
  })

  it("recovers after a transient installation-time lookup failure", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    mockInstallTime.mockRejectedValueOnce(new Error("unavailable"))

    await expect(refreshNotificationPermission()).resolves.toBe("denied")

    mockInstallTime.mockResolvedValueOnce(new Date(1_800_000_000_000))
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
  })

  it("keeps a refusal retryable on this install while Android recommends a rationale", async () => {
    mockRequest.mockResolvedValueOnce("not_determined")
    await expect(promptNotificationPermission()).resolves.toBe("not_determined")
    expect(requestedInstallId).toBe("android:1700000000000")
    expect(Alert.alert).not.toHaveBeenCalled()

    mockRationale.mockResolvedValue(true)
    resetNotificationPermissionState()
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(Alert.alert).not.toHaveBeenCalled()
    expect(mockRequest).toHaveBeenCalledTimes(1)

    jest
      .mocked(Alert.alert)
      .mockImplementation((_, __, buttons) => buttons?.[1]?.onPress?.())
    const first = promptNotificationPermission()
    expect(promptNotificationPermission()).toBe(first)
    await expect(first).resolves.toBe("authorized")
    expect(Alert.alert).toHaveBeenCalledTimes(1)
    expect(mockRequest).toHaveBeenCalledTimes(2)
  })

  it.each(["cancel", "dismiss"])(
    "stops at rationale %s without requesting or stamping and allows a later action",
    async (action) => {
      mockRationale.mockResolvedValue(true)
      jest
        .mocked(Alert.alert)
        .mockImplementation((title, message, buttons, options) => {
          expect(title).toBe(i18n.t("notifications.rationale.title"))
          expect(message).toBe(i18n.t("notifications.rationale.message"))
          expect(buttons?.map((b) => b.text)).toEqual(["Cancel", "Continue"])
          expect(options?.cancelable).toBe(true)
          if (action === "cancel") buttons?.[0]?.onPress?.()
          else options?.onDismiss?.()
        })
      await expect(promptNotificationPermission()).resolves.toBe(
        "not_determined",
      )
      expect(mockRequest).not.toHaveBeenCalled()
      expect(mockSetRequested).not.toHaveBeenCalled()

      jest
        .mocked(Alert.alert)
        .mockImplementation((_, __, buttons) => buttons?.[1]?.onPress?.())
      await expect(promptNotificationPermission()).resolves.toBe("authorized")
      expect(mockRequest).toHaveBeenCalledTimes(1)
    },
  )

  it("rechecks the grant after Continue", async () => {
    mockRationale.mockResolvedValue(true)
    jest.mocked(Alert.alert).mockImplementation((_, __, buttons) => {
      mockStatus.mockResolvedValue("authorized")
      buttons?.[1]?.onPress?.()
    })
    await expect(promptNotificationPermission()).resolves.toBe("authorized")
    expect(mockRequest).not.toHaveBeenCalled()
  })

  it("reports a permanent block after a retry and never requests again", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    mockRationale.mockResolvedValue(true)
    jest
      .mocked(Alert.alert)
      .mockImplementation((_, __, buttons) => buttons?.[1]?.onPress?.())
    mockRequest.mockImplementationOnce(async () => {
      mockRationale.mockResolvedValue(false)
      return "denied"
    })
    await expect(promptNotificationPermission()).resolves.toBe("denied")
    await expect(refreshNotificationPermission()).resolves.toBe("denied")
    await expect(promptNotificationPermission()).resolves.toBe("denied")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(Alert.alert).toHaveBeenCalledTimes(1)
  })

  it("trusts Android if a rationale becomes available after an apparent block", async () => {
    mockRationale.mockResolvedValueOnce(false).mockResolvedValue(true)
    mockRequest.mockResolvedValueOnce("denied")
    await expect(promptNotificationPermission()).resolves.toBe("not_determined")
    expect(requestedInstallId).toBe("android:1700000000000")
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(Alert.alert).not.toHaveBeenCalled()
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it("offers Settings on the first possible inherited block, without losing the retry", async () => {
    const view = await renderHook(() => useNotificationPermissionStatus())
    mockRequest.mockResolvedValueOnce("denied")
    await act(async () => {
      await promptNotificationPermission()
    })
    expect(view.result.current).toBe("blocked_or_dismissed")
    await act(async () => {
      await promptNotificationPermission()
    })
    expect(view.result.current).toBe("authorized")
    await view.unmount()
  })

  it("allows another deliberate attempt after a possible swipe-away, then treats a repeated block as denied", async () => {
    mockRequest.mockResolvedValue("denied")
    await expect(promptNotificationPermission()).resolves.toBe("not_determined")
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).toHaveBeenCalledTimes(1)
    await expect(promptNotificationPermission()).resolves.toBe("denied")
    await expect(refreshNotificationPermission()).resolves.toBe("denied")
    expect(requestedInstallId).toBe("android:1700000000000")
  })

  it("does not mistake a revoked Android grant for a fresh installation", async () => {
    mockStatus.mockResolvedValueOnce("authorized")
    await expect(refreshNotificationPermission()).resolves.toBe("authorized")
    resetNotificationPermissionState()
    await expect(refreshNotificationPermission()).resolves.toBe("denied")
    mockRationale.mockResolvedValue(true)
    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(Alert.alert).not.toHaveBeenCalled()
    expect(mockRequest).not.toHaveBeenCalled()
  })

  it("does not stamp a failed native request and releases the prompt lock", async () => {
    mockRequest.mockRejectedValueOnce(new Error("No activity"))
    await expect(promptNotificationPermission()).rejects.toThrow("No activity")
    expect(mockSetRequested).not.toHaveBeenCalled()
    await expect(promptNotificationPermission()).resolves.toBe("authorized")
  })

  it("backfills a legacy pre-stamp record when OS permission is already settled", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("authorized")

    await expect(refreshNotificationPermission()).resolves.toBe("authorized")
    expect(requestedInstallId).toBe("android:1700000000000")
  })

  it("keeps a pre-stamp legacy backup with undecided Android permission open for an explicit prompt", async () => {
    requested = true
    requestedInstallId = undefined
    mockInstallTime.mockResolvedValue(new Date(1_800_000_000_000))

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(requestedInstallId).toBeUndefined()

    await expect(promptNotificationPermission()).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("android:1800000000000")
  })
})

describe("useNotificationPermissionStatus", () => {
  let appStateListener: ((state: AppStateStatus) => void) | undefined
  const remove = jest.fn()

  beforeEach(() => {
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, l) => {
      appStateListener = l
      return { remove }
    })
  })
  afterEach(() => {
    jest.mocked(AppState.addEventListener).mockRestore()
  })

  it("checks on mount and again when the app returns to the foreground", async () => {
    mockStatus.mockResolvedValueOnce("denied")
    const view = await renderHook(() => useNotificationPermissionStatus())
    expect(view.result.current).toBe("denied")

    mockStatus.mockResolvedValueOnce("authorized")
    await act(async () => appStateListener?.("background"))
    expect(mockStatus).toHaveBeenCalledTimes(1)
    await act(async () => appStateListener?.("active"))
    expect(mockStatus).toHaveBeenCalledTimes(2)
    expect(view.result.current).toBe("authorized")

    await view.unmount()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it("never shows a rationale or OS prompt on mount or resume after denial", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android")
    requested = true
    requestedInstallId = "android:1700000000000"
    mockRationale.mockResolvedValue(true)
    try {
      const view = await renderHook(() => useNotificationPermissionStatus())
      expect(view.result.current).toBe("not_determined")
      await act(async () => appStateListener?.("active"))
      expect(mockRationale).toHaveBeenCalledTimes(2)
      expect(Alert.alert).not.toHaveBeenCalled()
      expect(mockRequest).not.toHaveBeenCalled()
      await view.unmount()
    } finally {
      os.restore()
    }
  })

  it.each(["prompt", "refresh"])(
    "ignores an old grant that arrives after a newer %s",
    async (action) => {
      const view = await renderHook(() => useNotificationPermissionStatus())
      let finish!: (status: NotificationPermissionStatus) => void
      mockStatus.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve
        }),
      )
      const stale = refreshNotificationPermission()
      await act(async () => {
        if (action === "prompt") {
          mockRequest.mockResolvedValueOnce("denied")
          await promptNotificationPermission()
        } else {
          mockStatus.mockResolvedValueOnce("denied")
          await refreshNotificationPermission()
        }
        finish("authorized")
        await expect(stale).resolves.toBe("denied")
      })
      expect(view.result.current).toBe("denied")
      await view.unmount()
    },
  )

  it("publishes a prompt outcome to every subscriber", async () => {
    mockStatus.mockResolvedValue("not_determined")
    const view = await renderHook(() => useNotificationPermissionStatus())
    expect(view.result.current).toBe("not_determined")

    await act(async () => {
      await promptNotificationPermission()
    })
    expect(view.result.current).toBe("authorized")
    await view.unmount()
  })

  it("stays unknown when the read fails", async () => {
    mockStatus.mockRejectedValueOnce(new Error("native unavailable"))
    const view = await renderHook(() => useNotificationPermissionStatus())
    expect(view.result.current).toBe("unknown")
    await view.unmount()
  })
})
