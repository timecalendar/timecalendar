import { act, renderHook } from "@testing-library/react-native"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  hideClass,
  hideSubject,
  showAgain,
  undoMarks,
} from "@/features/class-marks/data"
import { recordUnknownError } from "@/firebase"

import { useHideActions } from "./hooks"

// The marks are tested on a real database in class-marks; here, what a screen learns of
// a write.

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/class-marks/data", () => ({
  hideClass: jest.fn(),
  hideSubject: jest.fn(),
  showAgain: jest.fn(),
  undoMarks: jest.fn(),
}))

beforeEach(() => jest.resetAllMocks())

const fail = () => {
  throw new Error("disk full")
}

it("says that a write was saved, and gives what takes it back", async () => {
  const algorithms = normalizeSubjectKey("Algorithms")
  const undo = [{ do: "delete", kind: "task", record: "x" }] as const
  jest.mocked(showAgain).mockReturnValue(undo)
  const { result } = await renderHook(() => useHideActions())
  const results = await act(async () => [
    result.current.hideByUid("uid-1"),
    result.current.hideByName("Algorithms"),
    result.current.showAgain({ classes: ["uid-1"], subjects: [algorithms] }),
    result.current.undo(undo),
  ])
  expect(results).toEqual([true, true, undo, true])
  expect(hideClass).toHaveBeenCalledWith("uid-1")
  expect(hideSubject).toHaveBeenCalledWith("Algorithms")
  expect(showAgain).toHaveBeenCalledWith({
    classes: ["uid-1"],
    subjects: [algorithms],
  })
  expect(undoMarks).toHaveBeenCalledWith(undo)
  expect(result.current.failed).toBe(false)
  expect(recordUnknownError).not.toHaveBeenCalled()
})

it("says that a write failed, reports it, and forgets it after the next one", async () => {
  jest.mocked(hideClass).mockImplementationOnce(fail)
  jest.mocked(showAgain).mockImplementationOnce(fail)
  const { result } = await renderHook(() => useHideActions())
  await act(async () => {
    expect(result.current.hideByUid("uid-1")).toBe(false)
  })
  expect(result.current.failed).toBe(true)
  expect(recordUnknownError).toHaveBeenLastCalledWith(
    expect.any(Error),
    "hidden-events/hideByUid",
  )
  await act(async () => {
    expect(result.current.showAgain({ classes: ["uid-1"] })).toBeUndefined()
  })
  expect(recordUnknownError).toHaveBeenLastCalledWith(
    expect.any(Error),
    "hidden-events/showAgain",
  )
  await act(async () => void result.current.hideByName("Algorithms"))
  expect(result.current.failed).toBe(false)
})
