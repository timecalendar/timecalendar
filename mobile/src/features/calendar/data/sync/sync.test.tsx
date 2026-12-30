import { onlineManager } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react-native"

import {
  ApiError,
  customFetch,
  readResponseEtag,
  readResponseRevalidating,
} from "@/api/mutator"
import { refreshNewestPage } from "@/features/activity"
import {
  findAll as findAllUserCalendars,
  updateNames as updateUserCalendarNames,
  upsert as upsertUserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import { recordUnknownError } from "@/firebase"
import { invalidateCalendarSyncEtag } from "@/storage"
import { createTestQueryClient } from "@/test-support/query-client"
import { refreshAnswer } from "@/test-support/refresh-answer"

import * as repository from "./repository"
import {
  isPassiveRefreshDue,
  MAX_REVALIDATION_FOLLOWUP_ATTEMPTS,
  REVALIDATION_FOLLOWUP_DELAY_MS,
  resetCalendarSyncCoordinatorForTests,
  syncCalendars,
  useSyncCalendars,
} from "./sync"

// The sync-wiring proof: mocks at the customFetch mutator seam (the designed seam,
// never the network) and drives the REAL generated sync mutation through a real
// QueryClient. Asserts the success chain (read tokens → POST /v1/calendars/sync →
// flatten DTOs to VERBATIM rows → commitSync(rows)), the no-tokens no-op, and the
// OBSERVABILITY SPLIT (D6): a fetch failure → isError, NO recordError; a commit
// throw → recordError + isError. The flattened payload handed to commitSync is
// verbatim insert ROWS (dtoToRow's output), not domain events. `mockReplaceAll`
// names the spy on the transactional commit (the drop+replace).
jest.mock("@/api/mutator", () => {
  const actual =
    jest.requireActual<typeof import("@/api/mutator")>("@/api/mutator")
  return {
    ...actual,
    customFetch: jest.fn(),
    readResponseEtag: jest.fn(),
    readResponseRevalidating: jest.fn(() => false),
  }
})
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
// `upsert` is mocked purely so the tests can PROVE it is never reached on this
// path: a full-row write would carry fromCalendarForPublic's hard-coded
// `visible: true` and unhide a hidden calendar on every sync (design D1).
jest.mock("@/features/calendar-sources/data/user-calendars", () => ({
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/user-calendars/refresh-problems",
  ),
  findAll: jest.fn(),
  updateNames: jest.fn(),
  upsert: jest.fn(),
}))
// The Activity trigger (TIM-399 / ADR 049 D3) is mocked at the FEATURE BARREL —
// the seam sync.ts actually imports — so these tests assert the edge (fired,
// forced, once, at the right point in the chain) without re-proving the
// coordinator's own policy, which coordinator.test.ts owns. The wiring is proven
// unmocked, end to end, in activity/data/triggers.test.tsx.
jest.mock("@/features/activity", () => ({ refreshNewestPage: jest.fn() }))
/** The phone still holds every link that was asked for: it takes all that came. */
const takeAll: typeof repository.commitSync = async (rows, answer) => ({
  written: rows.length,
  received: answer!.received,
})
jest.spyOn(repository, "commitSync").mockImplementation(takeAll)

const mockFetch = customFetch as jest.Mock
const mockReadResponseEtag = readResponseEtag as jest.Mock
const mockReadResponseRevalidating = readResponseRevalidating as jest.Mock
const mockFindAll = findAllUserCalendars as jest.Mock
const mockUpdateNames = updateUserCalendarNames as jest.Mock
const mockUpsert = upsertUserCalendar as jest.Mock
const mockRecordUnknownError = recordUnknownError as jest.Mock
const mockReplaceAll = repository.commitSync as jest.Mock
const mockRefreshActivity = refreshNewestPage as jest.Mock

/** A promise the test resolves by hand — never a timer. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const queryHarness = createTestQueryClient()
const wrapper = queryHarness.wrapper

const calendarToken = {
  id: "cal-1",
  token: "tok_123",
  name: "ENSEEIHT",
  schoolName: undefined,
  schoolId: undefined,
  lastUpdatedAt: new Date(),
  createdAt: new Date(),
  visible: true,
}

const dtoEvent = {
  type: "cm",
  color: "#1E88E5",
  groupColor: "#0D47A1",
  uid: "ev-1",
  title: "Algorithms",
  startsAt: "2026-06-16T09:00:00.000Z",
  endsAt: "2026-06-16T10:30:00.000Z",
  location: "Room A1",
  allDay: false,
  description: null,
  teachers: ["Dr. Ada"],
  tags: [{ name: "CM", color: "#FF0000", icon: "book" }],
  fields: { canceled: false },
  exportedAt: "2026-06-15T08:00:00.000Z",
}

const syncResponse = refreshAnswer([
  {
    calendar: { id: "cal-1", token: "tok_123", name: "ENSEEIHT" },
    events: [dtoEvent],
  },
])

beforeEach(() => {
  resetCalendarSyncCoordinatorForTests()
  jest.clearAllMocks()
  mockReadResponseRevalidating.mockReturnValue(false)
  mockReplaceAll.mockImplementation(takeAll)
  mockFindAll.mockResolvedValue([calendarToken])
  mockUpdateNames.mockResolvedValue(undefined)
  mockRefreshActivity.mockResolvedValue({ status: "updated" })
})

afterEach(() => {
  queryHarness.clear()
  mockFetch.mockReset()
  mockReadResponseEtag.mockReset()
  mockReadResponseRevalidating.mockReset()
  mockReplaceAll.mockReset()
  jest.useRealTimers()
})

describe("useSyncCalendars", () => {
  it("reads tokens, batch-syncs, and replaces with the flattened+mapped events", async () => {
    mockFetch.mockResolvedValueOnce(syncResponse)

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    let outcome
    await act(async () => {
      outcome = await result.current.sync()
    })

    // POST /v1/calendars/sync with the held tokens (batch, one call).
    expect(mockFetch.mock.calls[0]?.[0]).toBe("/v1/calendars/sync")
    expect(mockFetch.mock.calls[0]?.[1].body).toBe(
      JSON.stringify({ tokens: ["tok_123"] }),
    )
    // The flattened VERBATIM rows are replaced, carrying the parent calendar id +
    // the full DTO fidelity (groupColor, type enum, rich tag JSON) — no data loss.
    expect(mockReplaceAll).toHaveBeenCalledTimes(1)
    const replaced = mockReplaceAll.mock.calls[0]?.[0]
    expect(replaced).toHaveLength(1)
    expect(replaced[0].uid).toBe("ev-1")
    expect(replaced[0].userCalendarId).toBe("cal-1")
    expect(replaced[0].groupColor).toBe("#0D47A1")
    expect(replaced[0].type).toBe("cm")
    expect(JSON.parse(replaced[0].tags)).toEqual([
      { name: "CM", color: "#FF0000", icon: "book" },
    ])
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
    expect(outcome).toMatchObject({
      status: "events-ready",
      metadata: "current",
    })
  })

  it("is a no-op (no request) when there are no tokens", async () => {
    mockFindAll.mockResolvedValue([])

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    let outcome
    await act(async () => {
      outcome = await result.current.sync()
    })

    expect(mockFetch).not.toHaveBeenCalled()
    expect(mockReplaceAll).not.toHaveBeenCalled()
    expect(result.current.isError).toBe(false)
    expect(outcome).toEqual({ status: "no-calendars" })
  })

  it("does not ask for a calendar that has no token yet, until it has one", async () => {
    const withoutToken = { ...calendarToken, id: "cal-2", token: "" }
    mockFindAll.mockResolvedValue([calendarToken, withoutToken])
    mockFetch.mockResolvedValueOnce(syncResponse)

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      await result.current.sync()
    })

    expect(mockFetch.mock.calls[0]?.[1].body).toBe(
      JSON.stringify({ tokens: ["tok_123"] }),
    )
    await expect(isPassiveRefreshDue()).resolves.toBe(false)

    mockFindAll.mockResolvedValue([
      calendarToken,
      { ...withoutToken, token: "tok_456" },
    ])
    await expect(isPassiveRefreshDue()).resolves.toBe(true)
  })

  it("asks for nothing when no calendar has a token yet", async () => {
    mockFindAll.mockResolvedValue([{ ...calendarToken, token: "" }])

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      await result.current.sync()
    })

    expect(mockFetch).not.toHaveBeenCalled()
    await expect(isPassiveRefreshDue()).resolves.toBe(false)
  })

  it("flips isError without recordError when the fetch fails (recoverable)", async () => {
    mockFetch.mockRejectedValueOnce(new Error("offline"))

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      await result.current.sync()
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockReplaceAll).not.toHaveBeenCalled()
    // A fetch failure is recoverable — the last-good rows render; NOT recorded.
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it.each([
    ["the list of an older server", syncResponse.calendars],
    ["a captive-portal string", "<html>Sign in</html>"],
    ["an object without statuses", { calendars: [] }],
    ["nothing about a held token", refreshAnswer([])],
    ["an unknown status", { calendars: [], statuses: [{ token: "tok_123" }] }],
    [
      "found and not found",
      refreshAnswer(syncResponse.calendars, { missing: ["tok_123"] }),
    ],
    [
      "a calendar sent although it is not found",
      {
        ...refreshAnswer([], { missing: ["tok_123"] }),
        calendars: syncResponse.calendars,
      },
    ],
    [
      "a calendar sent twice",
      refreshAnswer([...syncResponse.calendars, ...syncResponse.calendars]),
    ],
  ])(
    "keeps last-good rows when held tokens come back as %s",
    async (_, response) => {
      mockFetch.mockResolvedValueOnce(response)

      const { result } = await renderHook(() => useSyncCalendars(), {
        wrapper,
      })
      let outcome: unknown
      await act(async () => {
        outcome = await result.current.sync()
      })

      expect(outcome).toEqual({ status: "failed", reason: "remote-read" })
      expect(mockReplaceAll).not.toHaveBeenCalled()
      await waitFor(() => expect(result.current.isError).toBe(true))
    },
  )

  it("records a replaceAll transaction failure (crash-worthy local write)", async () => {
    mockFetch.mockResolvedValueOnce(syncResponse)
    mockReplaceAll.mockRejectedValueOnce(new Error("sqlite boom"))

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    let outcome
    await act(async () => {
      outcome = await result.current.sync()
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError.mock.calls[0]?.[1]).toBe("calendar/sync")
    expect(outcome).toEqual({ status: "failed", reason: "event-write" })
  })

  it("skips a malformed DTO and records it, keeping every valid event (per-row tolerance)", async () => {
    // A malformed date the verbatim mapper can't shape: new Date("nope")
    // .toISOString() would throw RangeError and discard the WHOLE sync. The row
    // is skipped instead, the skip is recorded once under its own context, and
    // the valid rows still commit.
    mockFetch.mockResolvedValueOnce(
      refreshAnswer([
        {
          calendar: { id: "cal-1", token: "tok_123", name: "ENSEEIHT" },
          events: [
            { ...dtoEvent, uid: "broken", startsAt: "not-a-real-date" },
            { ...dtoEvent, uid: "broken-end", endsAt: "" },
            dtoEvent,
          ],
        },
      ]),
    )

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    let outcome
    await act(async () => {
      outcome = await result.current.sync()
    })

    expect(outcome).toMatchObject({
      status: "events-ready",
      metadata: "current",
    })
    expect(result.current.isError).toBe(false)
    const written = mockReplaceAll.mock.calls[0]?.[0]
    expect(written.map((row: { uid: string }) => row.uid)).toEqual(["ev-1"])
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError.mock.calls[0]?.[1]).toBe("calendar/sync-rows")
    expect(String(mockRecordUnknownError.mock.calls[0]?.[0])).toContain("2")
  })

  it("reset clears the error state", async () => {
    mockFetch.mockRejectedValueOnce(new Error("offline"))

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      await result.current.sync()
    })
    await waitFor(() => expect(result.current.isError).toBe(true))

    await act(() => {
      result.current.reset()
    })
    await waitFor(() => expect(result.current.isError).toBe(false))

    mockFetch.mockRejectedValueOnce(new Error("must not leak"))
    mockReplaceAll.mockRejectedValueOnce(new Error("must not leak"))
  })

  describe("name convergence", () => {
    const renamed = refreshAnswer([
      {
        calendar: { id: "cal-1", token: "tok_123", name: "L3 Informatique" },
        events: [dtoEvent],
      },
    ])

    it("writes every changed server name in one batched updateNames call", async () => {
      mockFetch.mockResolvedValueOnce(renamed)

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockUpdateNames).toHaveBeenCalledTimes(1)
      expect(mockUpdateNames).toHaveBeenCalledWith([
        { id: "cal-1", name: "L3 Informatique" },
      ])
      expect(result.current.isError).toBe(false)
    })

    it("gives the date of the classes the server answered with", async () => {
      const lastUpdatedAt = "2026-12-24T08:12:00.000Z"
      mockFetch.mockResolvedValueOnce(
        refreshAnswer([
          {
            calendar: {
              id: "cal-1",
              token: "tok_123",
              name: "ENSEEIHT",
              lastUpdatedAt,
            },
            events: [dtoEvent],
          },
        ]),
      )

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockUpdateNames).toHaveBeenCalledWith([
        { id: "cal-1", name: "ENSEEIHT", lastUpdatedAt },
      ])
    })

    it("keeps the former date when the phone keeps the former classes", async () => {
      mockFetch.mockResolvedValueOnce(
        refreshAnswer([
          {
            calendar: {
              id: "cal-1",
              token: "tok_123",
              name: "L3 Informatique",
              lastUpdatedAt: "2026-12-24T08:12:00.000Z",
            },
            events: [{ ...dtoEvent, startsAt: "not-a-real-date" }],
          },
        ]),
      )

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockUpdateNames).toHaveBeenCalledWith([
        { id: "cal-1", name: "L3 Informatique", lastUpdatedAt: undefined },
      ])
    })

    // Only the repository can tell: the name of the server may be stale beside it.
    it("gives the names that already match too, for the repository to compare", async () => {
      // syncResponse carries the same "ENSEEIHT" the local snapshot holds.
      mockFetch.mockResolvedValueOnce(syncResponse)

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockUpdateNames).toHaveBeenCalledWith([
        { id: "cal-1", name: "ENSEEIHT" },
      ])
    })

    // The correctness crux (design D1): a hidden calendar must converge on the
    // server name and STAY hidden. `visible` is a client-only field absent from
    // the DTO, so any full-row write would resurrect it on every sync.
    it("converges a hidden calendar's name without ever upserting a full row", async () => {
      mockFindAll.mockResolvedValue([{ ...calendarToken, visible: false }])
      mockFetch.mockResolvedValueOnce(renamed)

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockUpdateNames).toHaveBeenCalledWith([
        { id: "cal-1", name: "L3 Informatique" },
      ])
      // The only write reaching user_calendars is the name-only UPDATE: no
      // upsert anywhere on the sync path, so `visible: false` survives.
      expect(mockUpsert).not.toHaveBeenCalled()
      expect(Object.keys(mockUpdateNames.mock.calls[0]?.[0][0])).toEqual([
        "id",
        "name",
        "lastUpdatedAt",
        "subscriptionId",
      ])
    })

    it("keeps the replaced events and the last-good name when the name write fails", async () => {
      mockFetch.mockResolvedValueOnce(renamed)
      mockUpdateNames.mockRejectedValueOnce(new Error("sqlite boom"))

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      let outcome
      await act(async () => {
        outcome = await result.current.sync()
      })

      // The events the user came for stayed committed — the replace ran and was
      // not rolled back (two failure domains, design D3).
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
      // A context distinct from the replace's, so a permanently failing metadata
      // write is not mis-attributed to the event transaction.
      expect(mockRecordUnknownError.mock.calls[0]?.[1]).toBe(
        "calendar/sync-names",
      )
      expect(outcome).toMatchObject({
        status: "events-ready",
        metadata: "stale",
      })
    })
  })

  describe("serial coordination", () => {
    it("makes ordinary concurrent triggers join one pass", async () => {
      const response = deferred<typeof syncResponse>()
      mockFetch.mockReturnValueOnce(response.promise)
      const first = await renderHook(() => useSyncCalendars(), { wrapper })
      const second = await renderHook(() => useSyncCalendars(), { wrapper })

      let firstPromise!: ReturnType<typeof first.result.current.sync>
      let secondPromise!: ReturnType<typeof second.result.current.sync>
      await act(async () => {
        firstPromise = first.result.current.sync()
        secondPromise = second.result.current.sync()
        await Promise.resolve()
      })
      expect(mockFetch).toHaveBeenCalledTimes(1)

      await act(async () => {
        response.resolve(syncResponse)
        await Promise.all([firstPromise, secondPromise])
      })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(mockRefreshActivity).toHaveBeenCalledTimes(1)
    })

    it.each(["success", "failure"] as const)(
      "runs one coalesced fresh pass after older-pass %s and rereads tokens",
      async (settlement) => {
        const firstResponse = deferred<typeof syncResponse>()
        const newCalendar = { ...calendarToken, id: "cal-2", token: "tok_456" }
        mockFindAll
          .mockResolvedValueOnce([calendarToken])
          .mockResolvedValueOnce([calendarToken, newCalendar])
        mockFetch.mockReturnValueOnce(firstResponse.promise)
        if (settlement === "success") {
          mockFetch.mockResolvedValueOnce(
            refreshAnswer(syncResponse.calendars, { unsaved: ["tok_456"] }),
          )
        } else {
          mockFetch.mockRejectedValueOnce(new Error("fresh offline"))
        }
        const first = await renderHook(() => useSyncCalendars(), { wrapper })
        const importer = await renderHook(() => useSyncCalendars(), { wrapper })

        let oldPromise!: ReturnType<typeof first.result.current.sync>
        let freshOne!: ReturnType<typeof importer.result.current.sync>
        let freshTwo!: ReturnType<typeof importer.result.current.sync>
        await act(async () => {
          oldPromise = first.result.current.sync()
          freshOne = importer.result.current.sync({ freshAfterCurrent: true })
          freshTwo = importer.result.current.sync({ freshAfterCurrent: true })
          await Promise.resolve()
        })
        expect(mockFetch).toHaveBeenCalledTimes(1)

        await act(async () => {
          firstResponse.resolve(syncResponse)
          await Promise.all([oldPromise, freshOne, freshTwo])
        })

        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(mockFindAll).toHaveBeenCalledTimes(2)
        expect(mockFetch.mock.calls[1]?.[1].body).toBe(
          JSON.stringify({ tokens: ["tok_123", "tok_456"] }),
        )
        expect(mockReplaceAll).toHaveBeenCalledTimes(
          settlement === "success" ? 2 : 1,
        )
      },
    )

    it("queues a THIRD fresh request that arrives while the second pass runs", async () => {
      // The queued slot must be released when the fresh pass STARTS: a request
      // made after that pass read its tokens would otherwise join it and its
      // state (e.g. a calendar added just now) would never be synced.
      const firstResponse = deferred<typeof syncResponse>()
      const secondResponse = deferred<typeof syncResponse>()
      mockFetch
        .mockReturnValueOnce(firstResponse.promise)
        .mockReturnValueOnce(secondResponse.promise)
        .mockResolvedValueOnce(syncResponse)
      const caller = await renderHook(() => useSyncCalendars(), { wrapper })

      let first!: ReturnType<typeof caller.result.current.sync>
      let second!: ReturnType<typeof caller.result.current.sync>
      await act(async () => {
        first = caller.result.current.sync()
        second = caller.result.current.sync({ freshAfterCurrent: true })
        await Promise.resolve()
      })
      await act(async () => {
        firstResponse.resolve(syncResponse)
        await first
      })
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))

      let third!: ReturnType<typeof caller.result.current.sync>
      await act(async () => {
        third = caller.result.current.sync({ freshAfterCurrent: true })
        await Promise.resolve()
      })
      await act(async () => {
        secondResponse.resolve(syncResponse)
        await Promise.all([second, third])
      })
      expect(mockFetch).toHaveBeenCalledTimes(3)
      expect(mockFindAll).toHaveBeenCalledTimes(3)
    })

    it("starts the fresh pass after an older failure", async () => {
      const oldResponse = deferred<typeof syncResponse>()
      mockFetch
        .mockReturnValueOnce(oldResponse.promise)
        .mockResolvedValueOnce(syncResponse)
      const first = await renderHook(() => useSyncCalendars(), { wrapper })
      const importer = await renderHook(() => useSyncCalendars(), { wrapper })
      mockReplaceAll.mockRejectedValueOnce(new Error("old write failed"))

      let oldPromise!: ReturnType<typeof first.result.current.sync>
      let freshPromise!: ReturnType<typeof importer.result.current.sync>
      await act(async () => {
        oldPromise = first.result.current.sync()
        freshPromise = importer.result.current.sync({ freshAfterCurrent: true })
        await Promise.resolve()
      })

      await act(async () => {
        oldResponse.resolve(syncResponse)
        await Promise.all([oldPromise, freshPromise])
      })
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(mockReplaceAll).toHaveBeenCalledTimes(2)
    })
  })

  // TIM-399 / ADR 049 D3. Two separate claims live here: the trigger fires on
  // exactly the success path and nowhere else, and an Activity failure cannot
  // reach the sync's result. The second is the epic's acceptance criterion.
  describe("Activity refresh trigger", () => {
    it("fires exactly one FORCED refresh, after the event write committed", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockRefreshActivity).toHaveBeenCalledTimes(1)
      // Forced: a completed sync IS new activity, so the coordinator's
      // five-minute passive window must not suppress it.
      expect(mockRefreshActivity).toHaveBeenCalledWith({ force: true })
      // Ordering is the decision, not an incidental: "after event storage
      // succeeds". Asserted on the real call order rather than by reading the
      // source, so moving the line into the try block fails here.
      expect(mockRefreshActivity.mock.invocationCallOrder[0]).toBeGreaterThan(
        mockReplaceAll.mock.invocationCallOrder[0]!,
      )
    })

    it("fires nothing when replaceAll throws (the events were not stored)", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockReplaceAll.mockRejectedValueOnce(new Error("sqlite boom"))

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(mockRefreshActivity).not.toHaveBeenCalled()
    })

    it("fires nothing when the device holds no calendars (no request at all)", async () => {
      mockFindAll.mockResolvedValue([])

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(mockFetch).not.toHaveBeenCalled()
      expect(mockRefreshActivity).not.toHaveBeenCalled()
    })

    it("still fires when the LATER name convergence throws", async () => {
      // The two are separate failure domains and the Activity trigger sits
      // between them. Hanging it behind name convergence would silently suppress
      // Activity whenever a metadata write failed.
      mockFetch.mockResolvedValueOnce(
        refreshAnswer([
          {
            calendar: {
              id: "cal-1",
              token: "tok_123",
              name: "L3 Informatique",
            },
            events: [dtoEvent],
          },
        ]),
      )
      mockUpdateNames.mockRejectedValueOnce(new Error("sqlite boom"))

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(mockRefreshActivity).toHaveBeenCalledTimes(1)
    })

    // THE EPIC ACCEPTANCE CRITERION: "a calendar-sync success must remain a
    // success when the Activity refresh fails."
    it("keeps the sync a success when the Activity refresh reports a failure", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockRefreshActivity.mockResolvedValue({
        status: "failed",
        reason: "network",
      })

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      expect(result.current.isError).toBe(false)
      // Not recorded under ANY calendar context: an Activity fault is the
      // Activity coordinator's to report, and mis-attributing it here would bury
      // real sync faults.
      expect(mockRecordUnknownError).not.toHaveBeenCalled()
      // The events the student came for are stored exactly once and untouched by
      // the Activity outcome.
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(mockReplaceAll.mock.calls[0]?.[0]).toHaveLength(1)
    })

    it("does not hold isSyncing open while the Activity refresh is still running", async () => {
      // Unawaited by design: the calendar's spinner must not stay up on an
      // unrelated request. Driven by a deferred, never by a timer.
      const pending = deferred<{ status: string }>()
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockRefreshActivity.mockReturnValue(pending.promise)

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })

      // sync() has resolved and the spinner is down while the Activity request
      // is still in flight.
      expect(result.current.isSyncing).toBe(false)
      expect(result.current.isError).toBe(false)

      await act(async () => {
        pending.resolve({ status: "updated" })
        await pending.promise
      })
      expect(result.current.isError).toBe(false)
    })
  })

  it("forwards a non-Error commit rejection to the seam under its tag", async () => {
    mockFetch.mockResolvedValueOnce(syncResponse)
    mockReplaceAll.mockRejectedValueOnce("plain string boom")

    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      await result.current.sync()
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    // The seam (recordUnknownError) owns the non-Error normalization; sync just
    // forwards the raw rejection value under the "calendar/sync" tag.
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError.mock.calls[0]?.[0]).toBe("plain string boom")
    expect(mockRecordUnknownError.mock.calls[0]?.[1]).toBe("calendar/sync")
  })
})

describe("syncCalendars, without React", () => {
  afterEach(() => onlineManager.setOnline(true))

  it("asks and writes what the refresh of a screen does", async () => {
    mockFetch.mockResolvedValue(syncResponse)
    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    let ofScreen!: Awaited<ReturnType<typeof syncCalendars>>
    await act(async () => {
      ofScreen = await result.current.sync()
    })

    expect(await syncCalendars()).toEqual(ofScreen)

    for (const step of [
      mockFetch,
      mockReplaceAll,
      mockRefreshActivity,
      mockUpdateNames,
    ]) {
      expect(step).toHaveBeenCalledTimes(2)
      expect(step.mock.calls[1]).toEqual(step.mock.calls[0])
    }
    expect(await isPassiveRefreshDue()).toBe(false)
  })

  it("joins the refresh of a screen, or runs after it, and never beside it", async () => {
    const response = deferred<typeof syncResponse>()
    mockFetch
      .mockReturnValueOnce(response.promise)
      .mockResolvedValue(syncResponse)
    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })

    await act(async () => {
      const ofScreen = result.current.sync()
      const joined = syncCalendars()
      const after = syncCalendars({ freshAfterCurrent: true })
      const afterToo = result.current.sync({ freshAfterCurrent: true })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(mockFetch).toHaveBeenCalledTimes(1)

      response.resolve(syncResponse)
      await Promise.all([ofScreen, joined, after, afterToo])
    })
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(mockReplaceAll).toHaveBeenCalledTimes(2)
  })

  it("fails at once without a network, where a screen waits for it", async () => {
    onlineManager.setOnline(false)
    mockFetch.mockRejectedValueOnce(new Error("offline"))
    expect(await syncCalendars()).toEqual({
      status: "failed",
      reason: "remote-read",
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)

    mockFetch.mockResolvedValue(syncResponse)
    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      const waiting = result.current.sync()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(mockFetch).toHaveBeenCalledTimes(1)
      onlineManager.setOnline(true)
      expect(await waiting).toMatchObject({ status: "events-ready" })
    })
  })

  const bodies = () =>
    mockFetch.mock.calls.map(
      ([, { body }]) => JSON.parse(body as string) as unknown,
    )

  it.each([
    ["before", true],
    ["after", false],
  ])(
    "runs one whole refresh for both when a screen asks %s the background, behind another refresh",
    async (_, isScreenFirst) => {
      const response = deferred<typeof syncResponse>()
      mockFetch
        .mockReturnValueOnce(response.promise)
        .mockResolvedValue(syncResponse)
      const running = syncCalendars()
      const ofScreen = () => syncCalendars({ freshAfterCurrent: true })
      const inBackground = () =>
        syncCalendars({
          freshAfterCurrent: true,
          background: { until: Date.now() + 20_000, isAllowed: () => true },
        })
      const both = isScreenFirst
        ? [ofScreen(), inBackground()]
        : [inBackground(), ofScreen()]
      response.resolve(syncResponse)
      await Promise.all([running, ...both])

      expect(bodies()).toEqual([
        { tokens: ["tok_123"] },
        { tokens: ["tok_123"] },
      ])
      expect(mockRefreshActivity).toHaveBeenCalledTimes(2)
    },
  )

  it("does nothing in the background when a screen without a network kept it waiting", async () => {
    onlineManager.setOnline(false)
    mockFetch.mockResolvedValue(syncResponse)
    const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
    await act(async () => {
      const ofScreen = result.current.sync()
      const inBackground = syncCalendars({
        freshAfterCurrent: true,
        background: { until: Date.now() + 20, isAllowed: () => true },
      })
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(mockFetch).not.toHaveBeenCalled()

      onlineManager.setOnline(true)
      await ofScreen
      expect(await inBackground).toMatchObject({ status: "failed" })
    })
    expect(bodies()).toEqual([{ tokens: ["tok_123"] }])
  })

  it("refreshes for a screen after one in the background that failed", async () => {
    mockFetch
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(syncResponse)
    const inBackground = syncCalendars({
      background: { until: Date.now() + 20_000, isAllowed: () => true },
    })
    const ofScreen = syncCalendars()

    expect(await inBackground).toMatchObject({ status: "failed" })
    expect(await ofScreen).toMatchObject({ status: "events-ready" })
    expect(bodies()).toEqual([
      { tokens: ["tok_123"], background: true },
      { tokens: ["tok_123"] },
    ])
  })

  const syncModes = () =>
    mockFetch.mock.calls.map(
      ([, init]) =>
        (init?.headers as Record<string, string> | undefined)?.["X-Sync-Mode"],
    )

  it("does not let a plain manual sync join an in-flight automatic staleWhileRevalidate pass", async () => {
    const first = deferred<typeof syncResponse>()
    mockFetch
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(syncResponse)

    const automatic = syncCalendars({ staleWhileRevalidate: true })
    // Plain manual sync() without freshAfterCurrent MUST NOT join the SWR pass.
    const manual = syncCalendars()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockFetch).toHaveBeenCalledTimes(1)

    first.resolve(syncResponse)
    await Promise.all([automatic, manual])

    expect(bodies()).toEqual([{ tokens: ["tok_123"] }, { tokens: ["tok_123"] }])
    expect(syncModes()).toEqual(["swr", undefined])
  })

  it("runs a synchronous refresh after an in-flight staleWhileRevalidate pass when freshAfterCurrent is set", async () => {
    const first = deferred<typeof syncResponse>()
    mockFetch
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(syncResponse)

    const automatic = syncCalendars({ staleWhileRevalidate: true })
    const manual = syncCalendars({ freshAfterCurrent: true })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockFetch).toHaveBeenCalledTimes(1)

    first.resolve(syncResponse)
    await Promise.all([automatic, manual])

    expect(bodies()).toEqual([{ tokens: ["tok_123"] }, { tokens: ["tok_123"] }])
    expect(syncModes()).toEqual(["swr", undefined])
  })

  it("upgrades a queued staleWhileRevalidate pass to synchronous when a synchronous pass queues behind the same active pass", async () => {
    const first = deferred<typeof syncResponse>()
    mockFetch
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(syncResponse)

    const active = syncCalendars({
      background: { until: Date.now() + 20_000, isAllowed: () => true },
    })
    const queuedAutomatic = syncCalendars({ staleWhileRevalidate: true })
    const queuedManual = syncCalendars()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockFetch).toHaveBeenCalledTimes(1)

    first.resolve(syncResponse)
    await Promise.all([active, queuedAutomatic, queuedManual])

    expect(bodies()).toEqual([
      { tokens: ["tok_123"], background: true },
      { tokens: ["tok_123"] },
    ])
    expect(syncModes()).toEqual([undefined, undefined])
  })

  it("lets a staleWhileRevalidate pass join an in-flight synchronous refresh", async () => {
    const first = deferred<typeof syncResponse>()
    mockFetch.mockReturnValueOnce(first.promise)

    const manual = syncCalendars()
    const automatic = syncCalendars({ staleWhileRevalidate: true })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockFetch).toHaveBeenCalledTimes(1)

    first.resolve(syncResponse)
    await Promise.all([manual, automatic])

    expect(bodies()).toEqual([{ tokens: ["tok_123"] }])
    expect(syncModes()).toEqual([undefined])
  })

  describe("stale-while-revalidate bounded follow-up", () => {
    const updatedResponse = refreshAnswer([
      {
        calendar: { id: "cal-1", token: "tok_123", name: "ENSEEIHT" },
        events: [{ ...dtoEvent, location: "Room B2" }],
      },
    ])

    it("follows up with X-Sync-Mode: cache-only + If-None-Match and commits the updated room", async () => {
      jest.useFakeTimers()
      mockFetch
        .mockResolvedValueOnce(syncResponse)
        .mockResolvedValueOnce(updatedResponse)
      mockReadResponseEtag
        .mockReturnValueOnce('"v1"')
        .mockReturnValueOnce('"v2"')
      mockReadResponseRevalidating
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false)

      const outcome = await syncCalendars({ staleWhileRevalidate: true })
      expect(outcome).toMatchObject({
        status: "events-ready",
        revalidating: true,
      })
      // Stale response does NOT mark passive refresh fresh yet.
      expect(await isPassiveRefreshDue()).toBe(true)

      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS)
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(bodies()).toEqual([
        { tokens: ["tok_123"] },
        { tokens: ["tok_123"] },
      ])
      expect(mockFetch.mock.calls[0]?.[1].headers).toMatchObject({
        "X-Sync-Mode": "swr",
      })
      expect(mockFetch.mock.calls[1]?.[1].headers).toMatchObject({
        "If-None-Match": '"v1"',
        "X-Sync-Mode": "cache-only",
      })
      const secondRows = mockReplaceAll.mock.calls[1]?.[0]
      expect(secondRows[0].location).toBe("Room B2")
      expect(await isPassiveRefreshDue()).toBe(false)

      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3)
      expect(mockFetch).toHaveBeenCalledTimes(2)
    })

    it("handles 304 unchanged on follow-up without rewriting SQLite and marks fresh", async () => {
      jest.useFakeTimers()
      mockFetch
        .mockResolvedValueOnce(syncResponse)
        .mockRejectedValueOnce(
          new ApiError(304, undefined, null, '"v1"', false),
        )
      mockReadResponseEtag.mockReturnValueOnce('"v1"')
      mockReadResponseRevalidating.mockReturnValueOnce(true)

      await syncCalendars({ staleWhileRevalidate: true })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(await isPassiveRefreshDue()).toBe(true)

      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS)
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(mockFetch.mock.calls[1]?.[1].headers).toMatchObject({
        "If-None-Match": '"v1"',
        "X-Sync-Mode": "cache-only",
      })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(await isPassiveRefreshDue()).toBe(false)

      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3)
      expect(mockFetch).toHaveBeenCalledTimes(2)
    })

    it("stops without looping on follow-up failure and keeps passive refresh unlocked", async () => {
      jest.useFakeTimers()
      mockFetch
        .mockResolvedValueOnce(syncResponse)
        .mockRejectedValueOnce(new Error("offline"))
      mockReadResponseEtag.mockReturnValueOnce('"v1"')
      mockReadResponseRevalidating.mockReturnValueOnce(true)

      await syncCalendars({ staleWhileRevalidate: true })
      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS)
      expect(mockFetch).toHaveBeenCalledTimes(2)

      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3)
      expect(mockFetch).toHaveBeenCalledTimes(2)

      // 5 minutes after failure (not 15), foreground return can retry.
      jest.advanceTimersByTime(5 * 60_000)
      expect(await isPassiveRefreshDue()).toBe(true)
    })

    it("terminates after MAX_REVALIDATION_FOLLOWUP_ATTEMPTS without locking out foreground refresh when still revalidating", async () => {
      jest.useFakeTimers()
      mockFetch
        .mockResolvedValueOnce(syncResponse)
        .mockRejectedValueOnce(new ApiError(304, undefined, null, '"v1"', true))
        .mockRejectedValueOnce(new ApiError(304, undefined, null, '"v1"', true))
        .mockResolvedValueOnce(updatedResponse)
      mockReadResponseEtag
        .mockReturnValueOnce('"v1"')
        .mockReturnValueOnce('"v2"')
      mockReadResponseRevalidating
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false)

      await syncCalendars({ staleWhileRevalidate: true })
      await jest.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 10)

      expect(mockFetch).toHaveBeenCalledTimes(
        1 + MAX_REVALIDATION_FOLLOWUP_ATTEMPTS,
      )
      expect(syncModes()).toEqual(["swr", "cache-only", "cache-only"])
      // Stopping bounded polling while still revalidating must NOT lock out a
      // subsequent foreground return for 15 minutes.
      expect(await isPassiveRefreshDue()).toBe(true)

      // Next foreground refresh runs and locks in 15-minute freshness once done.
      await syncCalendars({ staleWhileRevalidate: true })
      expect(mockFetch).toHaveBeenCalledTimes(4)
      expect(await isPassiveRefreshDue()).toBe(false)
    })
  })

  describe("conditional sync with ETag and 304 Not Modified", () => {
    it("sends If-None-Match and skips tryDtoToRow, commitSync, and updateNames on 304", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-1"')

      const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
      await act(async () => {
        await result.current.sync()
      })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(mockUpdateNames).toHaveBeenCalledTimes(1)

      mockFetch.mockRejectedValueOnce(
        new ApiError(304, undefined, null, '"etag-1"'),
      )
      let secondOutcome
      await act(async () => {
        secondOutcome = await result.current.sync()
      })

      expect(mockFetch.mock.calls[1]?.[1].headers).toMatchObject({
        "If-None-Match": '"etag-1"',
      })
      expect(secondOutcome).toEqual({
        status: "events-ready",
        metadata: "current",
        received: new Set(["cal-1"]),
        notModified: true,
      })
      expect(result.current.isError).toBe(false)
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      expect(mockUpdateNames).toHaveBeenCalledTimes(1)
    })

    it("omits If-None-Match when any non-empty calendar is missing rows in SQLite while another still has rows", async () => {
      const calB = { ...calendarToken, id: "cal-2", token: "tok_456" }
      mockFindAll.mockResolvedValue([calendarToken, calB])
      const twoCalResponse = refreshAnswer([
        {
          calendar: { id: "cal-1", token: "tok_123", name: "ENSEEIHT" },
          events: [dtoEvent],
        },
        {
          calendar: { id: "cal-2", token: "tok_456", name: "TD" },
          events: [{ ...dtoEvent, uid: "ev-2" }],
        },
      ])
      mockFetch.mockResolvedValueOnce(twoCalResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-ab"')
      await syncCalendars()

      // Calendar A still has rows in SQLite, but Calendar B lost its rows -> MUST NOT send If-None-Match.
      const populatedSpy = jest
        .spyOn(repository, "readPopulatedCalendarIds")
        .mockReturnValueOnce(new Set(["cal-1"]))
      mockFetch.mockResolvedValueOnce(twoCalResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-ab"')
      await syncCalendars()
      expect(mockFetch.mock.calls[1]?.[1].headers).not.toHaveProperty(
        "If-None-Match",
      )
      expect(mockReplaceAll).toHaveBeenCalledTimes(2)
      populatedSpy.mockRestore()
    })

    it("preserves 304 reuse for legitimately empty calendars", async () => {
      const emptyResponse = refreshAnswer([
        {
          calendar: { id: "cal-1", token: "tok_123", name: "ENSEEIHT" },
          events: [],
        },
      ])
      mockFetch.mockResolvedValueOnce(emptyResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-empty"')
      await syncCalendars()

      const populatedSpy = jest
        .spyOn(repository, "readPopulatedCalendarIds")
        .mockReturnValueOnce(new Set())
      mockFetch.mockRejectedValueOnce(
        new ApiError(304, undefined, null, '"etag-empty"'),
      )
      const outcome = await syncCalendars()
      expect(mockFetch.mock.calls[1]?.[1].headers).toMatchObject({
        "If-None-Match": '"etag-empty"',
      })
      expect(outcome).toMatchObject({
        status: "events-ready",
        metadata: "current",
        received: new Set(["cal-1"]),
        notModified: true,
      })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
      populatedSpy.mockRestore()
    })

    it("re-fetches unconditionally if local DB generation bumps while a conditional 304 request is in flight", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-race"')
      await syncCalendars()

      mockFetch
        .mockImplementationOnce(async () => {
          invalidateCalendarSyncEtag()
          throw new ApiError(304, undefined, null, '"etag-race"')
        })
        .mockResolvedValueOnce(syncResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-race"')

      const outcome = await syncCalendars()
      expect(mockFetch).toHaveBeenCalledTimes(3)
      expect(mockFetch.mock.calls[1]?.[1].headers).toMatchObject({
        "If-None-Match": '"etag-race"',
      })
      expect(mockFetch.mock.calls[2]?.[1].headers).not.toHaveProperty(
        "If-None-Match",
      )
      expect(mockReplaceAll).toHaveBeenCalledTimes(2)
      expect(outcome).toMatchObject({
        status: "events-ready",
        metadata: "current",
        received: new Set(["cal-1"]),
      })
    })

    it("returns received calendar ids and notModified on background 304 so rolling widget/watch snapshots still rebuild", async () => {
      mockFetch.mockResolvedValueOnce(syncResponse)
      mockReadResponseEtag.mockReturnValueOnce('"etag-bg"')
      await syncCalendars()

      mockFetch.mockRejectedValueOnce(
        new ApiError(304, undefined, null, '"etag-bg"'),
      )
      const outcome = await syncCalendars({
        background: { until: Date.now() + 20_000, isAllowed: () => true },
      })

      expect(outcome).toMatchObject({
        status: "events-ready",
        metadata: "current",
        received: new Set(["cal-1"]),
        notModified: true,
        hasNameError: false,
      })
      expect(mockReplaceAll).toHaveBeenCalledTimes(1)
    })
  })
})
