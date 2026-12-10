// useStartupSync is the once-effect that fires the fire-and-forget startup sync.
// It is tested in isolation by mocking the sibling useSyncCalendars hook with a
// controllable sync spy — deterministic, no QueryClient / mutator chain (that
// chain is proven by sync.test.tsx). Proves: the effect calls sync() once on
// mount, a re-render does not re-fire it (the ref guard), and a launch that
// ended offline is retried passively on a background → active return, at most
// once per cooldown.
import { act, renderHook } from "@testing-library/react-native"
import { StrictMode } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { FOREGROUND_RETRY_COOLDOWN_MS, useStartupSync } from "./startup"
import { useSyncCalendars } from "./sync"

jest.mock("./sync", () => ({ useSyncCalendars: jest.fn() }))

const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockSync = jest.fn()

let appStateListener: ((state: AppStateStatus) => void) | undefined
const removeSubscription = jest.fn()

beforeEach(() => {
  mockSync.mockReset()
  mockSync.mockResolvedValue({ status: "events-ready", metadata: "current" })
  mockUseSyncCalendars.mockReturnValue({
    sync: mockSync,
    isSyncing: false,
    isError: false,
    reset: jest.fn(),
  })
  appStateListener = undefined
  removeSubscription.mockClear()
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void
      return { remove: removeSubscription } as never
    })
})

afterEach(() => {
  jest.restoreAllMocks()
})

async function returnToForeground(): Promise<void> {
  await act(async () => {
    appStateListener?.("background")
    appStateListener?.("active")
    await Promise.resolve()
  })
}

describe("useStartupSync", () => {
  it("fires the sync exactly once on mount", async () => {
    await renderHook(() => useStartupSync())
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("fires once under StrictMode's mount → unmount → mount effect replay", async () => {
    await renderHook(() => useStartupSync(), { wrapper: StrictMode })
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("does not re-fire even when the sync identity changes (the ref guard holds)", async () => {
    const { rerender } = await renderHook(() => useStartupSync())
    expect(mockSync).toHaveBeenCalledTimes(1)

    const secondSync = jest.fn().mockResolvedValue(undefined)
    mockUseSyncCalendars.mockReturnValue({
      sync: secondSync,
      isSyncing: false,
      isError: false,
      reset: jest.fn(),
    })
    rerender({})
    expect(mockSync).toHaveBeenCalledTimes(1)
    expect(secondSync).not.toHaveBeenCalled()
  })

  it("does not resync on foreground after a successful launch", async () => {
    await renderHook(() => useStartupSync())
    await act(async () => {
      await Promise.resolve()
    })
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 60 * 60 * 1000)
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("retries an offline launch on foreground, once per cooldown", async () => {
    const start = 1_800_000_000_000
    const now = jest.spyOn(Date, "now").mockReturnValue(start)
    mockSync.mockResolvedValue({ status: "failed", reason: "remote-read" })
    await renderHook(() => useStartupSync())
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockSync).toHaveBeenCalledTimes(1)

    // Inside the cooldown: no request.
    now.mockReturnValue(start + FOREGROUND_RETRY_COOLDOWN_MS - 1)
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(1)

    // An inactive → active blip (control centre) is not a return to the app.
    now.mockReturnValue(start + FOREGROUND_RETRY_COOLDOWN_MS)
    await act(async () => {
      appStateListener?.("inactive")
      appStateListener?.("active")
      await Promise.resolve()
    })
    expect(mockSync).toHaveBeenCalledTimes(1)

    // Past the cooldown after a real background trip: one passive retry.
    mockSync.mockResolvedValue({ status: "events-ready", metadata: "current" })
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(2)

    // That retry succeeded: later returns no longer sync.
    now.mockReturnValue(start + 3 * FOREGROUND_RETRY_COOLDOWN_MS)
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(2)
  })

  it("treats a rejected startup sync as failed and retries it on foreground", async () => {
    const start = 1_800_000_000_000
    const now = jest.spyOn(Date, "now").mockReturnValue(start)
    mockSync.mockRejectedValueOnce(new Error("offline"))
    await renderHook(() => useStartupSync())
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockSync).toHaveBeenCalledTimes(1)

    now.mockReturnValue(start + FOREGROUND_RETRY_COOLDOWN_MS)
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(2)
  })

  it("does not start a foreground retry while a sync is still in flight", async () => {
    const start = 1_800_000_000_000
    const now = jest.spyOn(Date, "now").mockReturnValue(start)
    mockSync.mockReturnValue(new Promise(() => {}))
    await renderHook(() => useStartupSync())
    expect(mockSync).toHaveBeenCalledTimes(1)

    now.mockReturnValue(start + FOREGROUND_RETRY_COOLDOWN_MS)
    await returnToForeground()
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("removes the AppState subscription on unmount", async () => {
    const { unmount } = await renderHook(() => useStartupSync())
    await unmount()
    expect(removeSubscription).toHaveBeenCalledTimes(1)
  })
})
