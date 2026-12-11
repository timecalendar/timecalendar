import { act, renderHook } from "@testing-library/react-native"
import {
  getInstallationTimeAsync,
  getIosIdForVendorAsync,
} from "expo-application"
import { AppState, type AppStateStatus, Platform } from "react-native"

import {
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
  requestNotificationPermission,
} from "@/firebase"

import {
  ensureNotificationPermission,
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
  mockRequest.mockResolvedValue("authorized")
})

describe("on iOS", () => {
  let os: ReturnType<typeof jest.replaceProperty> | undefined
  beforeEach(() => {
    os = jest.replaceProperty(Platform, "OS", "ios")
  })
  afterEach(() => os?.restore())

  it("never prompts when the caller does not allow it", async () => {
    await expect(ensureNotificationPermission(false)).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).not.toHaveBeenCalled()
    expect(mockSetRequested).not.toHaveBeenCalled()
  })

  it("prompts once when allowed, then never again automatically on the same install", async () => {
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(mockSetRequested).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("ios:ios-device-a")

    // iOS kept not_determined (e.g. the app was killed during the prompt).
    await expect(ensureNotificationPermission(true)).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it("prompts again after an iCloud backup restores onto a replacement iPhone", async () => {
    requested = true
    requestedInstallId = "ios:ios-device-a"
    mockIosVendorId.mockResolvedValue("ios-device-b")

    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("ios:ios-device-b")
  })

  it("prompts again when a pre-stamp legacy iCloud backup restores onto a new iPhone", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("not_determined")
    mockIosVendorId.mockResolvedValue("ios-device-b")

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(requestedInstallId).toBeUndefined()

    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("ios:ios-device-b")
  })

  it("backfills the install stamp on upgrade so a future iPhone restore prompts", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("authorized")

    await expect(refreshNotificationPermission()).resolves.toBe("authorized")
    expect(requestedInstallId).toBe("ios:ios-device-a")
  })

  it("retries lookup later if IDFV is temporarily unavailable before first unlock", async () => {
    requested = true
    requestedInstallId = "ios:ios-device-a"
    mockIosVendorId.mockResolvedValueOnce(null)

    await expect(ensureNotificationPermission(true)).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).not.toHaveBeenCalled()

    mockIosVendorId.mockResolvedValueOnce("ios-device-b")
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it("skips the prompt when the status is already settled", async () => {
    mockStatus.mockResolvedValue("authorized")
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).not.toHaveBeenCalled()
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
    expect(mockStatus).not.toHaveBeenCalled()
  })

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

  it("treats a backup restored onto a new Android install as undecided and prompts cleanly", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    mockInstallTime.mockResolvedValue(new Date(1_800_000_000_000))

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("android:1800000000000")
  })

  it("recovers after a transient installation-time lookup failure", async () => {
    requested = true
    requestedInstallId = "android:1700000000000"
    mockInstallTime.mockRejectedValueOnce(new Error("unavailable"))

    await expect(refreshNotificationPermission()).resolves.toBe("denied")

    mockInstallTime.mockResolvedValueOnce(new Date(1_800_000_000_000))
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("android:1800000000000")
  })

  it("defers automatic prompting while Android installation time is unavailable so denial never double-prompts", async () => {
    mockInstallTime.mockRejectedValueOnce(new Error("unavailable"))
    mockRequest.mockResolvedValue("not_determined")

    await expect(ensureNotificationPermission(true)).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).not.toHaveBeenCalled()
    expect(requested).toBe(false)

    mockInstallTime.mockResolvedValue(new Date(1_800_000_000_000))
    await expect(ensureNotificationPermission(true)).resolves.toBe("denied")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(requestedInstallId).toBe("android:1800000000000")

    // Foreground recovery sees the stamped install and never prompts a second time.
    await expect(ensureNotificationPermission(true)).resolves.toBe("denied")
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it("backfills a legacy pre-stamp record when OS permission is already settled", async () => {
    requested = true
    requestedInstallId = undefined
    mockStatus.mockResolvedValue("authorized")

    await expect(refreshNotificationPermission()).resolves.toBe("authorized")
    expect(requestedInstallId).toBe("android:1700000000000")
  })

  it("prompts once for a pre-stamp legacy backup with undecided Android permission", async () => {
    requested = true
    requestedInstallId = undefined
    mockInstallTime.mockResolvedValue(new Date(1_800_000_000_000))

    await expect(refreshNotificationPermission()).resolves.toBe(
      "not_determined",
    )
    expect(requestedInstallId).toBeUndefined()

    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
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
