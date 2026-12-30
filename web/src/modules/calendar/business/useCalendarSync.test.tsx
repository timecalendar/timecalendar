import { act, renderHook } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createTestQueryClient } from "@/test/render"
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
