import { onlineManager } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { calendarV1ControllerDeleteCalendar } from "@/api/generated/calendars/calendars"
import { ApiError } from "@/api/mutator"
import { remove as removeStorageKey, STORAGE_KEYS } from "@/storage"

import {
  cancelPendingServerCalendarDelete,
  drainPendingServerCalendarDeletes,
  enqueueServerCalendarDelete,
  getPendingServerCalendarDeletes,
  recordPendingServerCalendarDelete,
  resetPendingServerCalendarDeletesState,
  usePendingCalendarDeletesRuntime,
} from "./pending-deletes"
import { getByToken } from "./repository"

jest.mock("@/api/generated/calendars/calendars", () => ({
  calendarV1ControllerDeleteCalendar: jest.fn(),
}))
jest.mock("./repository", () => ({
  getByToken: jest.fn(() => Promise.resolve(undefined)),
}))

const mockDeleteCalendar = jest.mocked(calendarV1ControllerDeleteCalendar)
const mockGetByToken = jest.mocked(getByToken)

beforeEach(() => {
  jest.clearAllMocks()
  mockGetByToken.mockResolvedValue(undefined)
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

  it("still processes later deletes after an empty startup drain", async () => {
    await drainPendingServerCalendarDeletes()
    mockDeleteCalendar.mockResolvedValueOnce(undefined)

    enqueueServerCalendarDelete("tok-after-empty")
    await drainPendingServerCalendarDeletes()

    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)
    expect(mockDeleteCalendar).toHaveBeenCalledWith({
      token: "tok-after-empty",
    })
    expect(getPendingServerCalendarDeletes()).toEqual([])
  })

  it("drops a write-ahead record without calling the server if the calendar is still in SQLite", async () => {
    mockGetByToken.mockResolvedValueOnce({
      id: "cal-1",
      token: "tok-still-held",
    } as never)

    recordPendingServerCalendarDelete("tok-still-held")
    await drainPendingServerCalendarDeletes()

    expect(mockDeleteCalendar).not.toHaveBeenCalled()
    expect(getPendingServerCalendarDeletes()).toEqual([])
  })

  it("drops permanent 4xx failures while keeping 5xx/network errors queued", async () => {
    mockDeleteCalendar
      .mockRejectedValueOnce(new ApiError(400, "bad token"))
      .mockRejectedValueOnce(new ApiError(503, "unavailable"))

    recordPendingServerCalendarDelete("tok-bad")
    recordPendingServerCalendarDelete("tok-retry")
    await drainPendingServerCalendarDeletes()

    expect(getPendingServerCalendarDeletes()).toEqual(["tok-retry"])
  })

  it("does not starve later queued tokens when the first four fail with retryable errors", async () => {
    mockDeleteCalendar.mockImplementation(async ({ token }) => {
      if (token !== "tok-5") {
        throw new ApiError(503, "unavailable")
      }
    })

    for (const token of ["tok-1", "tok-2", "tok-3", "tok-4", "tok-5"]) {
      recordPendingServerCalendarDelete(token)
    }

    await drainPendingServerCalendarDeletes()

    expect(mockDeleteCalendar).toHaveBeenCalledTimes(5)
    expect(mockDeleteCalendar).toHaveBeenCalledWith({ token: "tok-5" })
    expect(getPendingServerCalendarDeletes()).toEqual([
      "tok-1",
      "tok-2",
      "tok-3",
      "tok-4",
    ])
  })

  it("keeps the token queued on failure and drains when retried", async () => {
    mockDeleteCalendar
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined)

    enqueueServerCalendarDelete("tok-offline")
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
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(1)

    await act(async () => {
      onlineManager.setOnline(true)
    })
    expect(mockDeleteCalendar).toHaveBeenCalledTimes(2)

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
