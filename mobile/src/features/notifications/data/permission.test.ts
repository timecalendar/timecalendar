import { act, renderHook } from "@testing-library/react-native"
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
import { getPermissionRequested, setPermissionRequested } from "./prefs"

jest.mock("@/firebase", () => ({
  getNotificationPermissionStatus: jest.fn(),
  requestNotificationPermission: jest.fn(),
}))
jest.mock("./prefs", () => ({
  getPermissionRequested: jest.fn(),
  setPermissionRequested: jest.fn(),
}))

const mockStatus = jest.mocked(getNotificationPermissionStatus)
const mockRequest = jest.mocked(requestNotificationPermission)
const mockRequested = jest.mocked(getPermissionRequested)
const mockSetRequested = jest.mocked(setPermissionRequested)
let requested = false

beforeEach(() => {
  jest.clearAllMocks()
  resetNotificationPermissionState()
  requested = false
  mockRequested.mockImplementation(() => requested)
  mockSetRequested.mockImplementation(() => {
    requested = true
  })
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

  it("prompts once when allowed, then never again automatically", async () => {
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(mockSetRequested).toHaveBeenCalledTimes(1)

    // iOS kept not_determined (e.g. the app was killed during the prompt).
    await expect(ensureNotificationPermission(true)).resolves.toBe(
      "not_determined",
    )
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it("skips the prompt when the status is already settled", async () => {
    mockStatus.mockResolvedValue("authorized")
    await expect(ensureNotificationPermission(true)).resolves.toBe("authorized")
    expect(mockRequest).not.toHaveBeenCalled()
  })

  it("lets an explicit action prompt again and dedupes concurrent prompts", async () => {
    requested = true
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

  it("reads an ungranted permission as denied once asked", async () => {
    requested = true
    await expect(refreshNotificationPermission()).resolves.toBe("denied")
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
