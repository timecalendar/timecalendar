import { recordError as crashlyticsRecordError } from "@react-native-firebase/crashlytics"
import { act, renderHook } from "@testing-library/react-native"

import {
  change,
  create,
  getById,
  remove as removeEvent,
  RepeatingEventError,
} from "@/features/personal-events/data"

import { useDeleteEvent, useEventToEdit, useSaveEvent } from "./hooks"

// Mock B1's repository (the data barrel) so the hooks' wiring is asserted
// without a real DB (the B1 testing posture). @/firebase is real in the path —
// it delegates recordError to @react-native-firebase/crashlytics, mocked
// suite-wide by setup-firebase.ts — so asserting that mock proves the error
// reaches the observability seam.
jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  create: jest.fn(),
  change: jest.fn(),
  remove: jest.fn(),
  getById: jest.fn(),
}))

const mockCreate = create as jest.MockedFunction<typeof create>
const mockChange = change as jest.MockedFunction<typeof change>
const mockRemove = removeEvent as jest.MockedFunction<typeof removeEvent>
const mockGetById = getById as jest.MockedFunction<typeof getById>
const mockRecordError = crashlyticsRecordError as jest.Mock

const sampleEvent = {
  uid: "u1",
  title: "Lunch",
  color: "#E91E63",
  startsAt: new Date("2030-01-01T10:00:00.000Z"),
  endsAt: new Date("2030-01-01T11:00:00.000Z"),
  exportedAt: new Date("2030-01-01T09:00:00.000Z"),
  location: undefined,
  description: undefined,
}

beforeEach(() => {
  mockCreate.mockReset().mockResolvedValue(undefined)
  mockChange.mockReset().mockResolvedValue(undefined)
  mockRemove.mockReset().mockResolvedValue(undefined)
  mockGetById.mockReset().mockResolvedValue(undefined)
  mockRecordError.mockClear()
})

describe("useSaveEvent", () => {
  it("creates an event and reports no failure", async () => {
    const { result } = await renderHook(() => useSaveEvent())

    let ok = false
    await act(async () => {
      ok = await result.current.create(sampleEvent)
    })

    expect(ok).toBe(true)
    expect(mockCreate).toHaveBeenCalledWith(sampleEvent)
    expect(result.current.failed).toBe(false)
    expect(mockRecordError).not.toHaveBeenCalled()
  })

  it("changes only the fields it is given", async () => {
    const { result } = await renderHook(() => useSaveEvent())

    let ok = false
    await act(async () => {
      ok = await result.current.change({ uid: "u1" }, { title: "Dinner" })
    })

    expect(ok).toBe(true)
    expect(mockChange).toHaveBeenCalledWith("u1", { title: "Dinner" })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it.each([
    ["create", mockCreate],
    ["change", mockChange],
  ] as const)(
    "records a failed %s through @/firebase and sets the failure flag",
    async (action, mock) => {
      const failure = new Error("write boom")
      mock.mockRejectedValueOnce(failure)
      const { result } = await renderHook(() => useSaveEvent())

      let ok = true
      await act(async () => {
        ok =
          action === "create"
            ? await result.current.create(sampleEvent)
            : await result.current.change({ uid: "u1" }, { title: "Dinner" })
      })

      expect(ok).toBe(false)
      expect(mockRecordError).toHaveBeenCalledWith(expect.anything(), failure)
      expect(result.current.failed).toBe(true)
    },
  )

  it("wraps a non-Error rejection before recording it", async () => {
    mockCreate.mockRejectedValueOnce("string failure")
    const { result } = await renderHook(() => useSaveEvent())

    await act(async () => {
      await result.current.create(sampleEvent)
    })

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: "string failure" }),
    )
  })
})

describe("useDeleteEvent", () => {
  it("calls repository.remove on success", async () => {
    const { result } = await renderHook(() => useDeleteEvent())

    let ok = false
    await act(async () => {
      ok = await result.current.remove({ uid: "u1" })
    })

    expect(ok).toBe(true)
    expect(mockRemove).toHaveBeenCalledWith("u1")
    expect(result.current.failed).toBe(false)
  })

  it("records a rejected remove through @/firebase and sets the failure flag", async () => {
    const failure = new Error("delete boom")
    mockRemove.mockRejectedValueOnce(failure)
    const { result } = await renderHook(() => useDeleteEvent())

    let ok = true
    await act(async () => {
      ok = await result.current.remove({ uid: "u1" })
    })

    expect(ok).toBe(false)
    expect(mockRecordError).toHaveBeenCalledWith(expect.anything(), failure)
    expect(result.current.failed).toBe(true)
  })

  it("wraps a non-Error remove rejection before recording it", async () => {
    mockRemove.mockRejectedValueOnce("delete string failure")
    const { result } = await renderHook(() => useDeleteEvent())

    await act(async () => {
      await result.current.remove({ uid: "u1" })
    })

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: "delete string failure" }),
    )
  })
})

describe("one date of an event that repeats", () => {
  const date = { uid: "u1", day: "2026-10-29" }

  it("reports the change and the delete that the store refuses", async () => {
    mockChange.mockRejectedValueOnce(new RepeatingEventError())
    mockRemove.mockRejectedValueOnce(new RepeatingEventError())
    const { result } = await renderHook(() => ({
      save: useSaveEvent(),
      deletion: useDeleteEvent(),
    }))
    await act(async () => {
      expect(await result.current.save.change(date, { title: "Gym" })).toBe(
        false,
      )
      expect(await result.current.deletion.remove(date)).toBe(false)
    })
    expect(result.current.save.failed).toBe(true)
    expect(result.current.deletion.failed).toBe(true)
  })

  it("is read again when the day changes", async () => {
    mockGetById.mockResolvedValueOnce({ ...sampleEvent, day: date.day })
    const { result, rerender } = await renderHook(
      ({ day }: { day: string }) => useEventToEdit("u1", day),
      { initialProps: { day: date.day } },
    )
    expect(mockGetById).toHaveBeenCalledWith("u1", date.day)
    expect(result.current.status).toBe("found")

    mockGetById.mockReturnValueOnce(new Promise(() => {}))
    await rerender({ day: "2026-11-12" })
    expect(result.current.status).toBe("loading")
  })
})

describe("useEventToEdit", () => {
  it("is loading until getById resolves, then found", async () => {
    mockGetById.mockResolvedValueOnce(sampleEvent)
    const { result } = await renderHook(() => useEventToEdit("u1"))

    expect(mockGetById).toHaveBeenCalledWith("u1", undefined)
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current).toEqual({ status: "found", event: sampleEvent })
  })

  it("reports loading before the read settles", async () => {
    mockGetById.mockReturnValueOnce(new Promise(() => {}))
    const { result } = await renderHook(() => useEventToEdit("u1"))
    expect(result.current).toEqual({ status: "loading" })
  })

  it("is idle for create (no uid) and does not call getById", async () => {
    const { result } = await renderHook(() => useEventToEdit())
    expect(result.current).toEqual({ status: "idle" })
    expect(mockGetById).not.toHaveBeenCalled()
  })

  it("reports not-found for a uid that matches no event (G3-M11)", async () => {
    mockGetById.mockResolvedValueOnce(undefined)
    const { result } = await renderHook(() => useEventToEdit("gone"))
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current).toEqual({ status: "not-found" })
  })

  it("records a failed read and reports error, never an unhandled rejection (G3-M11)", async () => {
    mockGetById.mockRejectedValueOnce(new Error("db closed"))
    const { result } = await renderHook(() => useEventToEdit("u1"))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual({ status: "error" })
    expect(mockRecordError).toHaveBeenCalled()
  })

  it("drops a stale fetch when the uid changes mid-flight", async () => {
    // The first fetch (u1) stays pending; rerender to u2 (resolves immediately).
    // The effect cleanup for u1 flips its `active` to false, so when u1 finally
    // resolves its .then runs with `active === false` and does NOT settle —
    // the stale-fetch guard.
    let resolveFirst: (value: typeof sampleEvent) => void = () => {}
    const second = { ...sampleEvent, uid: "u2", title: "Second" }
    mockGetById
      .mockReturnValueOnce(
        new Promise((r) => {
          resolveFirst = r
        }),
      )
      .mockResolvedValueOnce(second)

    const { result, rerender } = await renderHook(
      ({ uid }: { uid: string }) => useEventToEdit(uid),
      { initialProps: { uid: "u1" } },
    )

    await act(async () => {
      rerender({ uid: "u2" })
      await Promise.resolve()
    })
    // u2 resolved and is the current event.
    expect(result.current).toEqual({ status: "found", event: second })

    // Now resolve the stale u1 fetch: its guard drops it (no state change).
    await act(async () => {
      resolveFirst({ ...sampleEvent, title: "Stale" })
      await Promise.resolve()
    })
    expect(result.current).toEqual({ status: "found", event: second })
  })

  it("reads a changed uid as loading at once — never the previous event", async () => {
    mockGetById
      .mockResolvedValueOnce(sampleEvent)
      .mockReturnValueOnce(new Promise(() => {}))
    const { result, rerender } = await renderHook(
      ({ uid }: { uid: string }) => useEventToEdit(uid),
      { initialProps: { uid: "u1" } },
    )
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.status).toBe("found")

    await act(async () => {
      rerender({ uid: "u2" })
    })
    expect(result.current).toEqual({ status: "loading" })
  })
})
