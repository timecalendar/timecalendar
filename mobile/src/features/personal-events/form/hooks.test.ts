import { recordError as crashlyticsRecordError } from "@react-native-firebase/crashlytics"
import { act, renderHook } from "@testing-library/react-native"

import {
  create,
  EventChangedError,
  getById,
} from "@/features/personal-events/data"

import { useCreateEvent, useEventToEdit } from "./hooks"

// Mock B1's repository (the data barrel) so the hooks' wiring is asserted
// without a real DB (the B1 testing posture). @/firebase is real in the path —
// it delegates recordError to @react-native-firebase/crashlytics, mocked
// suite-wide by setup-firebase.ts — so asserting that mock proves the error
// reaches the observability seam.
jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  create: jest.fn(),
  getById: jest.fn(),
}))

const mockCreate = create as jest.MockedFunction<typeof create>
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
  mockGetById.mockReset().mockResolvedValue(undefined)
  mockRecordError.mockClear()
})

describe("useCreateEvent", () => {
  it("creates an event and reports no failure", async () => {
    const { result } = await renderHook(() => useCreateEvent())

    let outcome: string | null = null
    await act(async () => {
      outcome = await result.current.create(sampleEvent)
    })

    expect(outcome).toBe("saved")
    expect(mockCreate).toHaveBeenCalledWith(sampleEvent, undefined)
    expect(result.current.failure).toBeNull()
    expect(mockRecordError).not.toHaveBeenCalled()
  })

  it("records a failure through @/firebase and sets the failure flag", async () => {
    const failure = new Error("write boom")
    mockCreate.mockRejectedValueOnce(failure)
    const { result } = await renderHook(() => useCreateEvent())

    let outcome: string | null = null
    await act(async () => {
      outcome = await result.current.create(sampleEvent)
    })

    expect(outcome).toBe("failed")
    expect(mockRecordError).toHaveBeenCalledWith(expect.anything(), failure)
    expect(result.current.failure).toBe("failed")
  })

  it("says that the event is there again, which is no failure to report", async () => {
    mockCreate.mockRejectedValueOnce(new EventChangedError())
    const { result } = await renderHook(() => useCreateEvent())
    const lost = {
      uid: "u0",
      startsAt: sampleEvent.startsAt,
      isOnce: true,
      family: "u0",
      zone: "Europe/Paris",
      isWithItsSeries: true,
    }
    const outcomes: string[] = []
    const add = () =>
      act(async () => {
        outcomes.push(await result.current.create(sampleEvent, lost))
      })
    await add()
    expect(result.current.failure).toBe("changed")
    expect(mockRecordError).not.toHaveBeenCalled()
    expect(mockCreate).toHaveBeenCalledWith(sampleEvent, expect.any(Function))
    await add()
    expect(result.current.failure).toBeNull()
    expect(outcomes).toEqual(["changed", "saved"])
  })

  it("wraps a non-Error rejection before recording it", async () => {
    mockCreate.mockRejectedValueOnce("string failure")
    const { result } = await renderHook(() => useCreateEvent())

    await act(async () => {
      await result.current.create(sampleEvent)
    })

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: "string failure" }),
    )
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
  it("is read again when the day of a series changes", async () => {
    const day = "2026-10-29"
    mockGetById.mockResolvedValueOnce({ ...sampleEvent, day })
    const { result, rerender } = await renderHook(
      (props: { day: string }) => useEventToEdit("u1", props.day),
      { initialProps: { day } },
    )
    expect(mockGetById).toHaveBeenCalledWith("u1", day)
    expect(result.current.status).toBe("found")

    mockGetById.mockReturnValueOnce(new Promise(() => {}))
    await rerender({ day: "2026-11-12" })
    expect(result.current.status).toBe("loading")
  })
})
