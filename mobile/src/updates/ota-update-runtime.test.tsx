import { act, cleanup, render } from "@testing-library/react-native"
import type { UseUpdatesReturnType } from "expo-updates"
import React from "react"
import type { AppStateStatus, NativeEventSubscription } from "react-native"

const mockReloadAsync = jest.fn(() => Promise.resolve())
const mockCheckForUpdateAsync = jest.fn(() =>
  Promise.resolve({ isAvailable: false }),
)
const mockFetchUpdateAsync = jest.fn(() => Promise.resolve({ isNew: true }))
const mockRecordUnknownError = jest.fn()
const mockSetCrashlyticsAttributes = jest.fn(() => Promise.resolve())
type MockUpdateState = Pick<
  UseUpdatesReturnType,
  "currentlyRunning" | "isUpdatePending"
>

function createMockUpdateState(): MockUpdateState {
  return {
    currentlyRunning: {
      updateId: "update-id",
      channel: "production",
      runtimeVersion: "runtime-version",
      createdAt: new Date("2026-08-25T12:00:00.000Z"),
      isEmbeddedLaunch: false,
      isEmergencyLaunch: false,
      emergencyLaunchReason: null,
    },
    isUpdatePending: false,
  }
}

let mockUpdateState = createMockUpdateState()
let mockUpdatesEnabled = true

jest.mock("expo-updates", () => ({
  get isEnabled() {
    return mockUpdatesEnabled
  },
  checkForUpdateAsync: mockCheckForUpdateAsync,
  fetchUpdateAsync: mockFetchUpdateAsync,
  reloadAsync: mockReloadAsync,
  useUpdates: jest.fn(() => mockUpdateState),
}))

jest.mock("@/firebase", () => ({
  recordUnknownError: mockRecordUnknownError,
  setCrashlyticsAttributes: mockSetCrashlyticsAttributes,
}))

type AppStateListener = (state: AppStateStatus) => void

const listeners = new Set<AppStateListener>()
const removeListener = jest.fn()
const mockAppState = {
  currentState: "active" as AppStateStatus,
  addEventListener: jest.fn((_: string, listener: AppStateListener) => {
    listeners.add(listener)
    return {
      remove: () => {
        listeners.delete(listener)
        removeListener()
      },
    } as NativeEventSubscription
  }),
}

type RuntimeModule = typeof import("./ota-update-runtime")
type GuardModule = typeof import("./reload-guard")

function loadRuntime(): RuntimeModule & GuardModule {
  jest.resetModules()
  jest.doMock("react", () => React)
  jest.doMock("react-native", () => ({ AppState: mockAppState }))
  return {
    ...jest.requireActual<GuardModule>("./reload-guard"),
    ...jest.requireActual<RuntimeModule>("./ota-update-runtime"),
  }
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

async function emitAppState(state: AppStateStatus) {
  await act(async () => {
    for (const listener of [...listeners]) {
      listener(state)
    }
  })
}

async function crossBoundary(backgroundDurationMs = 30_000) {
  await emitAppState("background")
  if (backgroundDurationMs > 0) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(backgroundDurationMs)
    })
  }
  await emitAppState("active")
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000)
  })
}

describe("OtaUpdateRuntime", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    listeners.clear()
    mockUpdateState = createMockUpdateState()
    mockUpdatesEnabled = true
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: false })
    mockFetchUpdateAsync.mockResolvedValue({ isNew: true })
  })

  afterEach(async () => {
    await cleanup()
    jest.useRealTimers()
  })

  it("installs downloaded OTA identity and renders no UI", async () => {
    const { OtaUpdateRuntime } = loadRuntime()

    const view = await render(<OtaUpdateRuntime />)

    expect(view.toJSON()).toBeNull()
    expect(mockSetCrashlyticsAttributes).toHaveBeenCalledWith({
      otaUpdateId: "update-id",
      otaChannel: "production",
      otaRuntimeVersion: "runtime-version",
      otaCreatedAt: "2026-08-25T12:00:00.000Z",
      otaIsEmbedded: "false",
    })
  })

  it("uses deterministic embedded and development attribute fallbacks", async () => {
    mockUpdateState = {
      currentlyRunning: {
        isEmbeddedLaunch: true,
        isEmergencyLaunch: false,
        emergencyLaunchReason: null,
      },
      isUpdatePending: false,
    }
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)

    expect(mockSetCrashlyticsAttributes).toHaveBeenCalledWith({
      otaUpdateId: "embedded",
      otaChannel: "",
      otaRuntimeVersion: "",
      otaCreatedAt: "",
      otaIsEmbedded: "true",
    })
  })

  it("checks on start and again on every return to the foreground", async () => {
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(1)

    // The shared controller throttles background checks to one a minute.
    jest.setSystemTime(Date.now() + 61_000)
    await crossBoundary()

    expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(2)
    expect(mockReloadAsync).not.toHaveBeenCalled()
  })

  it("downloads in the background and reloads once at the next boundary", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1)

    // Staying foregrounded never reloads under the user.
    await emitAppState("active")
    expect(mockReloadAsync).not.toHaveBeenCalled()

    await crossBoundary()
    await crossBoundary()
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("does not treat inactive alone as a foreground boundary", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    await emitAppState("inactive")
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })

    expect(mockReloadAsync).not.toHaveBeenCalled()
  })

  it("hands an update downloaded by the native launch check to the controller", async () => {
    mockUpdateState = { ...mockUpdateState, isUpdatePending: true }
    mockCheckForUpdateAsync
      .mockResolvedValueOnce({ isAvailable: false })
      .mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    await flush()
    await crossBoundary()

    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("does not reload on a short background pause (e.g. Android permission dialog) and keeps the update pending", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    // Android emits background → active for transient permission dialogs.
    await crossBoundary(5_000)
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    // A later real background stay applies the still-pending update.
    await crossBoundary(30_000)
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("defers reloads while an interactive hold is active and applies them after release", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime, holdOtaReload, hasActiveReloadHold } =
      loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    const releaseFirst = holdOtaReload()
    const releaseSecond = holdOtaReload()
    expect(hasActiveReloadHold()).toBe(true)

    await crossBoundary(60_000)
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    // Calling one release twice must not drop another active hold.
    releaseFirst()
    releaseFirst()
    expect(hasActiveReloadHold()).toBe(true)

    await crossBoundary(60_000)
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    releaseSecond()
    expect(hasActiveReloadHold()).toBe(false)

    await crossBoundary(30_000)
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("invalidates a pending reload if the app backgrounds again during the grace window and retries later", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(200)
    })
    // User leaves the app again before the 800 ms grace window expires.
    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    // Returning after a real background stay retries and applies the update.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("invalidates a pending reload if a short pause occurs during the grace window and retries on the next long stay", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(200)
    })
    // A transient dialog pauses and resumes before the grace window ends.
    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    await crossBoundary(30_000)
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("invalidates a pending reload if the runtime unmounts during the grace window", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    const view = await render(<OtaUpdateRuntime />)
    await flush()

    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    await emitAppState("active")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(200)
    })
    await view.unmount()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("defers the reload while a notification tap owns the foreground", async () => {
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime, markNotificationNavigation } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    // The tap arrives just after the foreground event, inside the grace window.
    await emitAppState("background")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    await emitAppState("active")
    markNotificationNavigation()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    expect(mockReloadAsync).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    // Leaving the notification's screen releases the guard.
    await crossBoundary()
    expect(mockReloadAsync).toHaveBeenCalledTimes(1)
  })

  it("records a rejected reload and retries it at the next boundary", async () => {
    const error = new Error("reload failed")
    mockReloadAsync.mockRejectedValueOnce(error)
    mockCheckForUpdateAsync.mockResolvedValue({ isAvailable: true })
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    await crossBoundary()
    await crossBoundary()

    expect(mockRecordUnknownError).toHaveBeenCalledWith(error, "ota/reload")
    expect(mockReloadAsync).toHaveBeenCalledTimes(2)
  })

  it("records check failures with their phase", async () => {
    const error = new Error("offline")
    mockCheckForUpdateAsync.mockRejectedValueOnce(error)
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()

    expect(mockRecordUnknownError).toHaveBeenCalledWith(error, "ota/check")
  })

  it("stays inert when expo-updates is disabled", async () => {
    mockUpdatesEnabled = false
    const { OtaUpdateRuntime } = loadRuntime()

    await render(<OtaUpdateRuntime />)
    await flush()
    await crossBoundary()

    expect(mockCheckForUpdateAsync).not.toHaveBeenCalled()
    expect(mockReloadAsync).not.toHaveBeenCalled()
  })

  it("guards side effects across remounts and cleans up each listener", async () => {
    const { OtaUpdateRuntime } = loadRuntime()
    const first = await render(<OtaUpdateRuntime />)
    await flush()
    await first.unmount()
    const second = await render(<OtaUpdateRuntime />)
    await flush()
    await second.unmount()

    expect(mockSetCrashlyticsAttributes).toHaveBeenCalledTimes(1)
    expect(listeners.size).toBe(0)
  })

  it("records rejected attribute installation once without retrying", async () => {
    const error = new Error("attributes failed")
    mockSetCrashlyticsAttributes.mockRejectedValueOnce(error)
    const { OtaUpdateRuntime } = loadRuntime()

    const first = await render(<OtaUpdateRuntime />)
    await flush()
    await first.unmount()
    await render(<OtaUpdateRuntime />)

    expect(mockRecordUnknownError).toHaveBeenCalledWith(error, "ota/attributes")
    expect(mockSetCrashlyticsAttributes).toHaveBeenCalledTimes(1)
  })
})
