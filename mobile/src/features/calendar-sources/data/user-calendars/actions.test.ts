import { act, renderHook } from "@testing-library/react-native"

import { recordUnknownError } from "@/firebase"

import { useUserCalendarActions } from "./actions"
import {
  cancelPendingServerCalendarDelete,
  drainPendingServerCalendarDeletes,
  recordPendingServerCalendarDelete,
} from "./pending-deletes"
import { getById, remove, setVisible } from "./repository"

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("./pending-deletes", () => ({
  recordPendingServerCalendarDelete: jest.fn(),
  cancelPendingServerCalendarDelete: jest.fn(),
  drainPendingServerCalendarDeletes: jest.fn(() => Promise.resolve()),
}))
jest.mock("./repository", () => ({
  getById: jest.fn(),
  hasOwnNames: () => false,
  setVisible: jest.fn(),
  remove: jest.fn(),
}))

const mockRecordUnknownError = recordUnknownError as jest.Mock
const mockGetById = getById as jest.Mock
const mockSetVisible = setVisible as jest.Mock
const mockRemove = remove as jest.Mock
const mockRecordDelete = recordPendingServerCalendarDelete as jest.Mock
const mockCancelDelete = cancelPendingServerCalendarDelete as jest.Mock
const mockDrainDeletes = drainPendingServerCalendarDeletes as jest.Mock

beforeEach(() => {
  mockGetById.mockReset().mockResolvedValue({
    id: "cal-1",
    token: "tok-1",
  })
  mockSetVisible.mockReset().mockResolvedValue(undefined)
  mockRemove.mockReset().mockResolvedValue(undefined)
  mockRecordDelete.mockReset()
  mockCancelDelete.mockReset()
  mockDrainDeletes.mockReset().mockResolvedValue(undefined)
  mockRecordUnknownError.mockReset()
})

describe("useUserCalendarActions", () => {
  it("records server-delete intent write-ahead before local remove and drains after", async () => {
    const { result } = await renderHook(() => useUserCalendarActions())
    let visibleOk: boolean | undefined
    let removeOk: boolean | undefined
    await act(async () => {
      visibleOk = await result.current.setVisible("cal-1", false)
    })
    await act(async () => {
      removeOk = await result.current.remove("cal-1")
    })

    expect(mockSetVisible).toHaveBeenCalledWith("cal-1", false)
    expect(mockRecordDelete).toHaveBeenCalledWith("tok-1")
    expect(mockRemove).toHaveBeenCalledWith("cal-1")
    expect(mockDrainDeletes).toHaveBeenCalledTimes(1)
    expect(mockRecordDelete.mock.invocationCallOrder[0]!).toBeLessThan(
      mockRemove.mock.invocationCallOrder[0]!,
    )
    expect(mockRemove.mock.invocationCallOrder[0]!).toBeLessThan(
      mockDrainDeletes.mock.invocationCallOrder[0]!,
    )
    expect(visibleOk).toBe(true)
    expect(removeOk).toBe(true)
    expect(result.current.failed).toBe(false)
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("records a setVisible failure, resolves false, and flips the failure flag", async () => {
    mockSetVisible.mockRejectedValueOnce(new Error("db write failed"))

    const { result } = await renderHook(() => useUserCalendarActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.setVisible("cal-1", true)
    })

    expect(ok).toBe(false)
    expect(mockRecordUnknownError).toHaveBeenCalledWith(
      expect.any(Error),
      "user-calendars/setVisible",
    )
    expect(result.current.failed).toBe(true)
  })

  it("rolls back the write-ahead server-delete record if local remove fails", async () => {
    mockRemove.mockRejectedValueOnce(new Error("db delete failed"))

    const { result } = await renderHook(() => useUserCalendarActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.remove("cal-1")
    })

    expect(ok).toBe(false)
    expect(mockRecordDelete).toHaveBeenCalledWith("tok-1")
    expect(mockCancelDelete).toHaveBeenCalledWith("tok-1")
    expect(mockDrainDeletes).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).toHaveBeenCalledWith(
      expect.any(Error),
      "user-calendars/remove",
    )
    expect(result.current.failed).toBe(true)
  })

  it("clears the failure flag on a subsequent successful write", async () => {
    mockRemove.mockRejectedValueOnce(new Error("db delete failed"))

    const { result } = await renderHook(() => useUserCalendarActions())
    await act(async () => {
      await result.current.remove("cal-1")
    })
    expect(result.current.failed).toBe(true)

    await act(async () => {
      await result.current.remove("cal-2")
    })
    expect(result.current.failed).toBe(false)
  })
})
