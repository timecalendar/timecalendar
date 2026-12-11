import { onlineManager } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { calendarV1ControllerDeleteCalendar } from "@/api/generated/calendars/calendars"
import { remove as removeStorageKey, STORAGE_KEYS } from "@/storage"

import {
  cancelPendingServerCalendarDelete,
  drainPendingServerCalendarDeletes,
  enqueueServerCalendarDelete,
  getPendingServerCalendarDeletes,
  resetPendingServerCalendarDeletesState,
  usePendingCalendarDeletesRuntime,
} from "./pending-deletes"

jest.mock("@/api/generated/calendars/calendars", () => ({
  calendarV1ControllerDeleteCalendar: jest.fn(),
}))

const mockDeleteCalendar = jest.mocked(calendarV1ControllerDeleteCalendar)

beforeEach(() => {
  jest.clearAllMocks()
  resetPendingServerCalendarDeletesState()
  removeStorageKey(STORAGE_KEYS.pendingCalendarDeletes)
})

describe("pending server calendar deletes queue", () => {
  it("immediately deletes on the server when online and clears the queue", async () => {
    mockDeleteCalendar.mockResolvedValueOnce(undefined)

    enqueueServerCalendarDelete("tok-online")
    await drainPendingServerCalendarDeletes()

    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)
    expect(mockDeleteCalendar).toHaveBeenCalledWith({ token: "tok-online" })
    expect(getPendingServerCalendarDeletes()).toEqual([])
  })

  it("keeps the token queued on failure and drains when retried", async () => {
    mockDeleteCalendar
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined)

    enqueueServerCalendarDelete("tok-offline")
    // Allow initial fire-and-forget drain to settle
    await new Promise((resolve) => setImmediate(resolve))

    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)
    expect(getPendingServerCalendarDeletes()).toEqual(["tok-offline"])

    await drainPendingServerCalendarDeletes()

    expect(mockDeleteCalendar).toHaveBeenCalledTimes(2)
    expect(getPendingServerCalendarDeletes()).toEqual([])
  })

  it("cancels a queued delete if the calendar token is re-imported before draining", async () => {
    mockDeleteCalendar.mockRejectedValueOnce(new Error("offline"))

    enqueueServerCalendarDelete("tok-reimport")
    await new Promise((resolve) => setImmediate(resolve))
    expect(getPendingServerCalendarDeletes()).toEqual(["tok-reimport"])

    cancelPendingServerCalendarDelete("tok-reimport")
    expect(getPendingServerCalendarDeletes()).toEqual([])

    await drainPendingServerCalendarDeletes()
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)
  })

  it("drains on mount, network recovery, and foreground return", async () => {
    let appStateListener: ((state: AppStateStatus) => void) | undefined
    const removeAppState = jest.fn()
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, cb) => {
      appStateListener = cb
      return { remove: removeAppState }
    })

    mockDeleteCalendar.mockRejectedValue(new Error("offline"))
    enqueueServerCalendarDelete("tok-1")
    await new Promise((resolve) => setImmediate(resolve))
    mockDeleteCalendar.mockClear()

    onlineManager.setOnline(false)
    const view = await renderHook(() => usePendingCalendarDeletesRuntime())
    await act(async () => {})
    // Mount drain attempt
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)

    // Network recovery drain attempt
    await act(async () => {
      onlineManager.setOnline(true)
    })
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(2)

    // Foreground recovery succeeds and empties queue
    mockDeleteCalendar.mockResolvedValueOnce(undefined)
    await act(async () => {
      appStateListener?.("active")
      await new Promise((resolve) => setImmediate(resolve))
    })
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(3)
    expect(getPendingServerCalendarDeletes()).toEqual([])

    await view.unmount()
    expect(removeAppState).toHaveBeenCalledTimes(1)
    jest.mocked(AppState.addEventListener).mockRestore()
  })
})
