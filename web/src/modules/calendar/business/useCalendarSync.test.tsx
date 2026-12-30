import { act, renderHook } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestQueryClient } from "@/test/render"
import {
  MAX_REVALIDATION_FOLLOWUP_ATTEMPTS,
  REVALIDATION_FOLLOWUP_DELAY_MS,
} from "../data/queries/calendars"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import * as edits from "../store/workspaceEdits"
import { writeWorkspace } from "../store/workspaceWriter"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import { useCalendarSync } from "./useCalendarSync"

const sync = vi.hoisted(() => vi.fn())
vi.mock("../data/calendarServerFns", () => ({ refreshCalendarsRawFn: sync }))

const MINUTE = 60_000
const START = Date.parse("2026-12-14T07:00:00.000Z")

beforeEach(() => {
  vi.useFakeTimers({ now: START })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it("asks again for a timetable that another tab could not save", async () => {
  let visibility: DocumentVisibilityState = "visible"
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  )
  const setVisibility = (state: DocumentVisibilityState) => {
    visibility = state
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  }
  const answer = (uid: string) => [
    makeSynced("token-one", "L3", [makeEventData({ uid })]),
  ]
  const backend = await openTestWorkspace()
  await workspaceActions.addCalendar({ token: "token-one", name: "L3" })
  sync.mockResolvedValue({ calendars: answer("first"), missing: [] })
  const queryClient = createTestQueryClient()
  const { result } = renderHook(() => useCalendarSync(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(sync).toHaveBeenCalledOnce()

  setVisibility("hidden")
  await act(() => vi.advanceTimersByTimeAsync(20 * MINUTE))
  // The other tab refreshes, and only its date fits in the storage.
  await act(() =>
    writeWorkspace(
      backend,
      edits.applySyncResults(answer("second"), new Date().toISOString()),
      { withTimetables: false },
    ),
  )
  const shown = () =>
    useWorkspaceStore.getState().eventCache["token-one"]?.events[0]?.uid
  expect(shown()).toBe("first")
  expect(result.current.lastSyncedAt).toBe(new Date(START).toISOString())

  sync.mockResolvedValue({ calendars: answer("third"), missing: [] })
  await act(() => vi.advanceTimersByTimeAsync(MINUTE))
  setVisibility("visible")
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(shown()).toBe("third")
})

describe("stale-while-revalidate bounded follow-up", () => {
  const TOKEN = "token-swr"

  const rawSyncResponse = (
    location: string,
    {
      etag,
      revalidating = false,
      unchanged = false,
    }: { etag: string; revalidating?: boolean; unchanged?: boolean },
  ) =>
    new Response(
      JSON.stringify(
        unchanged
          ? { unchanged: true }
          : {
              calendars: [
                {
                  calendar: {
                    id: "cal-swr",
                    token: TOKEN,
                    name: "L3",
                    schoolId: null,
                    schoolName: null,
                    lastUpdatedAt: "2026-12-14T07:00:00.000Z",
                  },
                  events: [
                    {
                      uid: "ev-1",
                      title: "Algo",
                      startsAt: "2026-12-14T08:00:00.000Z",
                      endsAt: "2026-12-14T09:30:00.000Z",
                      allDay: false,
                      type: "class",
                      color: "#42A5F5",
                      groupColor: "#9C27B0",
                      location,
                      description: null,
                      teachers: [],
                      tags: [],
                      fields: {},
                    },
                  ],
                },
              ],
              statuses: [{ token: TOKEN, status: "found" }],
            },
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ETag: etag,
          ...(revalidating ? { "X-Sync-Revalidating": "1" } : {}),
        },
      },
    )

  const mountSync = async () => {
    await openTestWorkspace()
    await workspaceActions.addCalendar({ token: TOKEN, name: "L3" })
    const queryClient = createTestQueryClient()
    return renderHook(() => useCalendarSync(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    })
  }

  beforeEach(() => {
    sync.mockReset()
  })

  it("picks up an updated room via a cache-only follow-up with If-None-Match", async () => {
    sync
      .mockResolvedValueOnce(
        rawSyncResponse("Salle A", { etag: '"v1"', revalidating: true }),
      )
      .mockResolvedValueOnce(
        rawSyncResponse("Salle B", { etag: '"v2"', revalidating: false }),
      )

    await mountSync()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(
      useWorkspaceStore.getState().eventCache[TOKEN]?.events[0]?.location,
    ).toBe("Salle A")
    expect(sync).toHaveBeenNthCalledWith(1, {
      data: { tokens: [TOKEN], mode: "swr" },
    })

    await act(() => vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS))
    expect(sync).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenNthCalledWith(2, {
      data: { tokens: [TOKEN], etag: '"v1"', mode: "cache-only" },
    })
    expect(
      useWorkspaceStore.getState().eventCache[TOKEN]?.events[0]?.location,
    ).toBe("Salle B")

    // No further follow-ups after revalidation completes.
    await act(() =>
      vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3),
    )
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it("handles 304 unchanged on follow-up without extra writes and stops", async () => {
    const applySpy = vi.spyOn(workspaceActions, "applySyncResults")
    sync
      .mockResolvedValueOnce(
        rawSyncResponse("Salle A", { etag: '"v1"', revalidating: true }),
      )
      .mockResolvedValueOnce(
        rawSyncResponse("Salle A", {
          etag: '"v1"',
          revalidating: false,
          unchanged: true,
        }),
      )

    await mountSync()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(applySpy).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS))
    expect(sync).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenNthCalledWith(2, {
      data: { tokens: [TOKEN], etag: '"v1"', mode: "cache-only" },
    })
    expect(applySpy).toHaveBeenCalledTimes(1)

    await act(() =>
      vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3),
    )
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it("stops without looping on follow-up failure and does not lock out foreground return for 15 minutes", async () => {
    let visibility: DocumentVisibilityState = "visible"
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility,
    )
    const setVisibility = (state: DocumentVisibilityState) => {
      visibility = state
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    }

    sync
      .mockResolvedValueOnce(
        rawSyncResponse("Salle A", { etag: '"v1"', revalidating: true }),
      )
      .mockRejectedValueOnce(new Error("Temporary outage"))
      .mockResolvedValueOnce(
        rawSyncResponse("Salle B", { etag: '"v2"', revalidating: false }),
      )

    await mountSync()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(sync).toHaveBeenCalledTimes(1)

    // Follow-up fails once and does not loop.
    await act(() => vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS))
    expect(sync).toHaveBeenCalledTimes(2)
    await act(() =>
      vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 3),
    )
    expect(sync).toHaveBeenCalledTimes(2)

    // Returning to the tab 1 minute later (well under 15m) is NOT locked out.
    setVisibility("hidden")
    await act(() => vi.advanceTimersByTimeAsync(MINUTE))
    setVisibility("visible")
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(sync).toHaveBeenCalledTimes(3)
    expect(
      useWorkspaceStore.getState().eventCache[TOKEN]?.events[0]?.location,
    ).toBe("Salle B")
  })

  it("terminates after MAX_REVALIDATION_FOLLOWUP_ATTEMPTS without locking out foreground refresh when still revalidating", async () => {
    let visibility: DocumentVisibilityState = "visible"
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility,
    )
    const setVisibility = (state: DocumentVisibilityState) => {
      visibility = state
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    }

    let revalidating = true
    sync.mockImplementation(() =>
      Promise.resolve(
        rawSyncResponse(revalidating ? "Salle A" : "Salle B", {
          etag: revalidating ? '"v1"' : '"v2"',
          revalidating,
        }),
      ),
    )

    await mountSync()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(sync).toHaveBeenCalledTimes(1)

    await act(() =>
      vi.advanceTimersByTimeAsync(REVALIDATION_FOLLOWUP_DELAY_MS * 10),
    )
    expect(sync).toHaveBeenCalledTimes(1 + MAX_REVALIDATION_FOLLOWUP_ATTEMPTS)
    expect(
      sync.mock.calls.map(
        ([arg]) => (arg as { data: { mode?: string } }).data.mode,
      ),
    ).toEqual(["swr", "cache-only", "cache-only"])

    // Leaving and returning 1 minute later (well under 15m) is NOT locked out.
    revalidating = false
    setVisibility("hidden")
    await act(() => vi.advanceTimersByTimeAsync(MINUTE))
    setVisibility("visible")
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(sync).toHaveBeenCalledTimes(2 + MAX_REVALIDATION_FOLLOWUP_ATTEMPTS)
    expect(
      useWorkspaceStore.getState().eventCache[TOKEN]?.events[0]?.location,
    ).toBe("Salle B")
  })
})
